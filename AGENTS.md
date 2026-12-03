# Architecture
- Derive annual cash balances from the unified dated transaction ledger, deduplicating legacy archive IDs; monthly rent allocations are not cash receipts, to avoid counting scheduled rent as income.
- Keep legacy JSON archives and the existing user_data Cloud table; use immutable ledger overrides and deletion IDs with local safety backups rather than destructive migrations, to preserve historical data.
- Annual export data and UI statistics must use the same report selector; export browser libraries are loaded inside user event handlers to keep SSR safe.
- Order the report operation log by saved newest-first entry order, not accounting dates; backdated entries must appear first without changing financial calculations.
- Keep the app code lock's unlocked flag in memory only and store the code as a digest, so a fresh app open or reload always asks for it while moving between screens does not.