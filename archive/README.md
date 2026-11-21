# Archive

Code that is no longer used by the application but has been kept for reference.
Nothing in here is served to the browser (it sits outside `frontend/`) and
nothing loads it.

## legacy-frontend-js/

`resident.js`, `staff.js` and `admin.js` were the page scripts of the original
interface. They were replaced during the redesign by:

| Old | Replaced by |
|---|---|
| `resident.js` | `frontend/js/resident-app.js` |
| `staff.js` | `frontend/js/staff-app.js` |
| `admin.js` | `frontend/js/admin-app.js`, `admin-pages.js`, `admin-users.js` |

Archived on 2026-10-02 after confirming that no HTML page, script, backend file,
package script or deployment file referenced them. The untouched originals also
remain in the pre-redesign backup folder.

They are safe to delete once you are comfortable with the new interface.
