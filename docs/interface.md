# Interface verification

The site remains available at http://localhost:5173/ when the local launcher is running. Use /auth/select-role for a training account. Never use actual patient information.

## Design and behavior

- src/design.css defines brand colors, focus treatment, surface tokens, motion and responsive layouts. Public pages default to light. The appearance selector offers dark and system preferences.
- src/Shared.tsx contains the native modal and side panel, help, status feedback, errors and publication counters. src/Shell.tsx contains the authenticated navigation, scoped search and notification inbox.
- Ctrl+K or Cmd+K opens search in a workspace. Arrow keys move between matches. Search only queries collections available to the current role. Referral search uses a limited set of returned records. No new search endpoint was introduced.
- Personal preferences for language, compact navigation and theme use local browser storage. The directory keeps public filters in browser history. Location is not persisted. Record searches, credentials and clinical form drafts are not written to local storage.
- Record actions require explicit review and confirmation before submission. Closing changed forms requests confirmation. Actions still call the existing endpoints. Time displays use Africa/Kigali.
- Mobile patient navigation appears at 680 CSS pixels and below. The navigation drawer replaces the sidebar at 960 pixels and below. Reports provide the existing permission-controlled exports. Clinical tables do not add unrestricted downloads.

## Release checks

Run npm test and npm run build. The component suite uses jsdom with mocked service responses. CSS checks evaluate the applicable width rules in the custom stylesheet at 375, 768, 1280 and 1600 pixels. These tests do not provide browser screenshots, true element geometry, device testing or accessibility certification.

Before release, check on real devices at the four widths, 200% text zoom, reduced motion, high contrast and both color schemes. Tab through each dialog, its cancel action and restored focus. Review public search, hospital profile return, role switching, password reset, drawer navigation, notifications, patient actions and print output. Test with screen readers. Obtain professional translation review and photography rights confirmation.

## Integration boundaries

- Only the six existing role definitions are available. No additional clinical permissions, cross-organization switching, document exchange, patient-visible support history or draft persistence was added.
- The UI language can differ from the server notification preference. The server accepts English, French and Kinyarwanda. Some portal copy and clinical labels remain English.
- The public directory displays only approved fields. Empty records do not generate example logos, placeholder physicians, unpublished metrics or rankings.
- The manifest and vector icon provide branding. There is no offline cache for clinical content. Branded error views are available at /403, /404, /500, /503, /offline, /session-expired and /maintenance. Serving an error document during total infrastructure failure needs separate gateway configuration.

