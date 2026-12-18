import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiClientError } from '../../../services/api-client';
import { mergeMessages, parseMessageSequence } from '../messaging-state';
import type { DirectConversationSummary, DirectMessage, MessagingApiContract, MessageHistoryPage } from '../messaging.types';

interface ThreadState {
  summary: DirectConversationSummary | null;
  messages: DirectMessage[];
  loading: boolean;
  error: boolean;
  unavailable: boolean;
  hasOlder: boolean;
  readThroughSequence: string;
}
const empty = (): ThreadState => ({ summary: null, messages: [], loading: false, error: false, unavailable: false, hasOlder: false, readThroughSequence: '0' });
interface Scope {
  api: MessagingApiContract;
  id: string;
  actor: string;
  reconcile: () => Promise<void>;
  loadOlder: () => Promise<void>;
  acceptSent: (message: DirectMessage) => void;
  setRenderedIds: (ids: readonly string[]) => void;
}

// Owns protected history only. Stream transport, sending and visible read markers
// are separate responsibilities. No private data is persisted in browser storage.
export function useMessageThread(api: MessagingApiContract, id: string, actor?: string) {
  const scopeRef = useRef<Scope | null>(null);
  const [owned, setOwned] = useState<{ scope: Scope | null; state: ThreadState }>({ scope: null, state: empty() });

  useEffect(() => {
    if (!actor || !id) { scopeRef.current = null; setOwned({ scope: null, state: empty() }); return; }
    const abort = new AbortController();
    let state = empty(), after: string | null = null, before: string | null = null;
    let renderedIds: string[] = [];
    const projectedVersion = new Map<string,string>();
    let pending = false, working: Promise<void> | null = null;
    const active = () => !abort.signal.aborted && scopeRef.current === scope;
    const publish = (patch: Partial<ThreadState>) => {
      if (!active()) return;
      state = { ...state, ...patch }; setOwned({ scope, state });
    };
    const fail = (error: unknown) => {
      // A transport interruption is not an access-generation change. Keep the
      // last authorized scope mounted, but disable interaction until reconciled.
      if (error instanceof TypeError || (error instanceof ApiClientError &&
        ([408, 429].includes(error.status) || error.status >= 500))) {
        publish({ error: true }); return;
      }
      after = null; before = null;renderedIds=[];projectedVersion.clear();
      publish({ ...empty(), error: true, unavailable: error instanceof ApiClientError && [401, 403, 404].includes(error.status) });
    };
    const validatePage = (page: MessageHistoryPage) => {
      if (!page.beforeCursor || !page.afterCursor || (page.nextCursor !== null && !page.nextCursor))
        throw new Error('Invalid history cursor');
      return mergeMessages(id, state.messages, page.items);
    };
    const synchronize = async () => {
      const summary = await api.get(id, abort.signal);
      if (!active()) return;
      if (summary.id !== id) throw new Error('Foreign conversation summary');
      for (const value of [summary.headSequence, summary.changeVersion, summary.lastReadSequence, summary.unreadCount])
        parseMessageSequence(value);
      const refreshIds = renderedIds.filter(key => state.messages.some(message => message.id === key) && projectedVersion.get(key) !== summary.changeVersion);
      const batches: string[][] = [];
      for (let offset=0;offset<refreshIds.length;offset+=20) batches.push(refreshIds.slice(offset,offset+20));
      const refresh = (page: MessageHistoryPage, requested: readonly string[], messages: DirectMessage[]) => {
        const seenIds = new Set<string>();
        const projections = page.renderedItems ?? [];
        for (const message of projections) {
          if (!requested.includes(message.id) || !messages.some(row => row.id === message.id) || seenIds.has(message.id))
            throw new Error('Invalid rendered message projection');
          seenIds.add(message.id);
        }
        const result = mergeMessages(id,messages,projections);
        for (const message of projections) projectedVersion.set(message.id,summary.changeVersion);
        return result;
      };
      // One bounded page per iteration, exclusive forward cursors. A send result
      // never advances this cursor; missing messages still arrive through REST.
      const seen = new Set<string>();
      do {
        const boundary = after;
        const requested = batches.shift() ?? [];
        const page = await api.history(id, { ...(boundary === null ? { limit: 30 } : { after: boundary, limit: 50 }), ...(requested.length ? { renderedIds: requested } : {}) }, abort.signal);
        if (!active()) return;
        const messages = refresh(page,requested,validatePage(page));
        if (page.nextCursor && boundary !== null && (page.nextCursor === boundary || seen.has(page.nextCursor)))
          throw new Error('History cursor did not advance');
        if (boundary === null) before = page.nextCursor;
        after = page.afterCursor;
        const pageTail = page.items[page.items.length - 1]?.sequence ?? state.readThroughSequence;
        const readThroughSequence = parseMessageSequence(pageTail) > parseMessageSequence(state.readThroughSequence)
          ? pageTail : state.readThroughSequence;
        publish({ summary, messages, readThroughSequence, error: false, unavailable: false, hasOlder: before !== null });
        // Initial/latest history is backwards-paged; its nextCursor belongs to
        // loadOlder, not forward catch-up.
        if (boundary === null || page.nextCursor === null) break;
        seen.add(page.nextCursor);
        after = page.nextCursor;
      } while (active());
      // Remaining viewport batches refresh projections only; they never move history/read cursors.
      for (const requested of batches) {
        if (!active()) return;
        const page = await api.history(id,{ ...(after ? {after} : {}),limit:1,renderedIds:requested },abort.signal);
        if (!active()) return;
        publish({messages:refresh(page,requested,state.messages)});
      }
    };
    const reconcile = (): Promise<void> => {
      if (!active()) return Promise.resolve();
      pending = true;
      if (working) return working;
      publish({ loading: true });
      working = Promise.resolve().then(async () => {
        try {
          do { pending = false; await synchronize(); } while (pending && active());
        } catch (error) { pending = false; fail(error); }
        finally { working = null; publish({ loading: false }); }
      });
      return working;
    };
    const loadOlder = (): Promise<void> => {
      if (!active() || working || !before || state.unavailable) return Promise.resolve();
      const boundary = before;
      publish({ loading: true });
      working = Promise.resolve().then(async () => {
        try {
          const page = await api.history(id, { before: boundary, limit: 30 }, abort.signal);
          if (!active()) return;
          const messages = validatePage(page);
          if (page.nextCursor === boundary) throw new Error('History cursor did not advance');
          before = page.nextCursor;
          publish({ messages, error: false, hasOlder: before !== null });
          // A hint received during this older-page request still reconciles.
          while (pending && active()) { pending = false; await synchronize(); }
        } catch (error) { pending = false; fail(error); }
        finally { working = null; publish({ loading: false }); }
      });
      return working;
    };
    const scope: Scope = { api, id, actor, reconcile, loadOlder, setRenderedIds: ids => {
      if (!active() || state.unavailable) return;
      renderedIds = [...new Set(ids)].filter(key => state.messages.some(message => message.id === key));
      if (state.summary && renderedIds.some(key => projectedVersion.get(key) !== state.summary!.changeVersion)) void reconcile();
    }, acceptSent: message => {
      if (!active() || state.unavailable || !state.summary) return;
      try { publish({ messages: mergeMessages(id, state.messages, [message]) }); }
      catch (error) { fail(error); }
    } };
    scopeRef.current = scope;
    setOwned({ scope, state });
    void reconcile();
    return () => { abort.abort(); if (scopeRef.current === scope) scopeRef.current = null; };
  }, [api, id, actor]);

  const currentScope = useCallback(() => {
    const scope = scopeRef.current;
    return scope === owned.scope && scope?.api === api && scope.id === id && scope.actor === actor ? scope : null;
  }, [api, id, actor, owned.scope]);
  // Mask during render, before effects can clear a previous actor/route's state.
  const ownsData = !!actor && owned.scope?.api === api && owned.scope.id === id && owned.scope.actor === actor;
  return { ...(ownsData ? owned.state : empty()),
    reconcile: useCallback(() => currentScope()?.reconcile() ?? Promise.resolve(), [currentScope]),
    loadOlder: useCallback(() => currentScope()?.loadOlder() ?? Promise.resolve(), [currentScope]),
    setRenderedIds: useCallback((ids: readonly string[]) => currentScope()?.setRenderedIds(ids), [currentScope]),
    acceptSent: useCallback((message: DirectMessage) => currentScope()?.acceptSent(message), [currentScope]),
  };
}
