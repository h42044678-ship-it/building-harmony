# Report appearance restoration
- [x] Identify the report appearance immediately before the annual reporting upgrade.
- [x] Restore its header, monthly grid, totals, summary rows, and operation cards using current report data and actions.
- [x] Verify year navigation, unchanged balances, editing, filtering, PDF/Excel exports, and mobile/desktop appearance with isolated browser test data; production records were not modified.
- [x] Apply the required package security update and check the preview.

# App code lock
- [x] Make the "كلمة المرور" setting actually gate the app: code asked on every fresh app open, stored only as a digest.
- [x] Cover the lock rules with tests and check the lock screen in the preview.