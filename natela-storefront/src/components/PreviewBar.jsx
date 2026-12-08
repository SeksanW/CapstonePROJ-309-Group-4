import { exitPreview, usePageContent } from "../context/PageContentContext";

/* The bar across the top while this tab shows a preview of unsaved
   "Main page edits" (PageContentContext). Shoppers never see it: only the
   tab opened from the admin's Preview button is in preview mode. */
export default function PreviewBar() {
  const { preview } = usePageContent();
  if (!preview || preview.loading) return null;
  const until = preview.expiresAt
    ? new Date(preview.expiresAt).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" })
    : null;
  return (
    <div className={`preview-bar${preview.expired ? " preview-bar--expired" : ""}`} role="status">
      <strong>{preview.expired ? "This preview has expired" : "Preview: not live yet"}</strong>
      <span>
        {preview.expired
          ? "You're seeing the live store. Press Preview in the admin again for a new link."
          : `Only this tab shows your unsaved changes${until ? ` (until ${until})` : ""}. Press Save in the admin to publish them.`}
      </span>
      <button type="button" onClick={exitPreview}>
        Exit preview
      </button>
    </div>
  );
}
