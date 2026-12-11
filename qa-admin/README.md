# Household admin verification
The SQL fixture contains the prior live function definitions only, without household data.
Install the pinned PGlite dependency using npm ci --prefix qa-private-gifts, then create a local symlink qa-admin/node_modules pointing to ../qa-private-gifts/node_modules and run node qa-admin/test.mjs.
This creates an isolated in-memory database with synthetic accounts and runs 11 authorization and compatibility checks against development/household-admin/schema.sql.
The SQL was applied on 2026-12-11 as tidyish_household_admin_permissions.
