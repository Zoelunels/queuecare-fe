# API contract

`API.md` in this folder is the **published API contract** of the backend (`queuecare-be`, commit `8d2532b`).
The backend repository is private: its implementation is not part of this public repository, but the
contract the frontend is built against is. Everything the frontend needs to know about the API — endpoints,
roles, request and response shapes, error codes, the booking and queue state machines, and the
Server-Sent Events stream format — is documented there.

The backend is the source of truth. CI checks this copy against the backend checkout used by the
end-to-end job and fails when they drift. The frontend additionally validates every response at runtime
with the Zod schemas in [`src/lib/api/schemas.ts`](../../src/lib/api/schemas.ts) and reports a contract
error instead of rendering data it does not understand.

## Backend access in CI

The end-to-end job checks out `queuecare-be` with a **read-only deploy key** installed on that repository only.
Its private half is stored as the Actions secret `BACKEND_DEPLOY_KEY` in this repository and is used only by
the backend checkout step (`persist-credentials: false`). It cannot write, and it cannot read any other
repository. Pull requests from forks do not receive secrets, so their end-to-end job fails at the first step
with an explanatory error; maintainers run it on branches of this repository.

To rotate: create a new key pair, add the public key to `queuecare-be` as a read-only deploy key, update the
secret, then delete the old deploy key.
