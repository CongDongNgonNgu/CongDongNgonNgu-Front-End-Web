# Website TEST build profile

The manual `Phase30 website TEST profile` workflow uses reviewed current main,
its successful push CI, existing deployment credentials, the shared frontend
deployment concurrency group and the normal atomic exchange/recovery path.
Normal main push deployments continue using the production API with all
attachment build flags explicitly off.

Before activation, provision the project-only HTTPS `/api/v1/` route to the
isolated TEST API. Its health response must identify `environment: test`;
the build refuses production, redirects and unavailable routes. This health
check is a routing preflight, not proof of cgroup bounds, SQL/R2 targets or UAT.
Those backend prerequisites must be verified independently before dispatch.

Dispatch `phase30-test` to build with same-origin API and IMAGE/VIDEO/TEXT UI.
The public release marker includes the exact SHA and profile. Open the real
website in the proven Chrome Work tab and hard reload before acceptance.
Reauthenticate normally against TEST if required. No mock or SSH result counts
as browser acceptance.

Dispatch `production` to restore the ordinary website build, then verify marker,
API selection and media-disabled UI before stopping the isolated API and removing
the temporary route. The frontend has no automatic time-based rollback: the
operator must complete this restoration within the isolated backend's bounded
window. Backend expiry alone does not restore the website. Do not activate
without a coordinated restoration operator. A later ordinary main push also
restores the ordinary profile; coordinate source changes during the UAT window.
This workflow changes no proxy configuration, private environment or secret.
