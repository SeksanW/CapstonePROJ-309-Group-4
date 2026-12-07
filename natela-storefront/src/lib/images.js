/* Photos uploaded through the admin are stored on Cloudinary at full size,
   often several MB straight off a camera (the home page hero was 8 MB, the
   cause of the slow load in D-SW-053). These helpers ask Cloudinary for a
   resized, compressed copy in the best format the browser supports (WebP or
   AVIF) by adding a transformation to the URL:

     …/image/upload/v1/products/a.jpg
     …/image/upload/f_auto,q_auto,c_limit,w_1600/v1/products/a.jpg

   The saved link never changes, and Cloudinary keeps each resized copy after
   making it once. c_limit means "shrink only": a small photo is never
   blown up. Anything that isn't a Cloudinary upload (the built-in
   /images/... files) is returned unchanged. */

const UPLOAD = "/image/upload/";

const isCloudinary = (url) => typeof url === "string" && url.includes("res.cloudinary.com") && url.includes(UPLOAD);

/* One copy, at most `width` pixels wide. */
export function sizedImage(url, width) {
  if (!isCloudinary(url)) return url;
  return url.replace(UPLOAD, `${UPLOAD}f_auto,q_auto,c_limit,w_${width}/`);
}

/* A srcset with several widths, so each screen downloads only what it needs
   (pair it with a `sizes` attribute). Undefined for non-Cloudinary images. */
export function imageSrcSet(url, widths) {
  if (!isCloudinary(url)) return undefined;
  return widths.map((width) => `${sizedImage(url, width)} ${width}w`).join(", ");
}
