# ApplyOne mixed-language backend

ApplyOne retains the existing TypeScript React frontend and NestJS application, controllers, schemas and services. The new automation, matching, job import, entitlement and worker modules use JavaScript in the same backend. They are not a second server.

The backend TypeScript compiler uses NodeNext and `allowJs: true` to emit both languages to `backend/dist/src`. JavaScript modules are CommonJS and use explicit `.js` imports for emitted modules, so both TypeScript and JavaScript resolve correctly. Do not add a `.ts` and `.js` with the same basename in the same folder. JavaScript is exercised by the agent test suite; `checkJs` remains disabled because the existing JavaScript modules do not yet carry complete JSDoc types.

The CI workflow uses Node 24 and verifies the frontend build, pricing and browser-assist suites, Prisma client generation and backend build plus agent tests. The mixed-language build test checks that every backend source file emits a runnable JavaScript module, with no duplicate output paths, and checks Nest provider registration across both languages. It does not start a server, connect to a real database, or submit external applications. Use verified local environment variables only when running the application; never commit credentials, uploaded résumés or database files.
