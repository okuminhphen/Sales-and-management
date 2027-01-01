/** Request just the pixels the frame needs. Other providers keep their own URLs. */
export const photoUrl = (url: string, width: number, height: number) =>
  url.replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?!s--)/,
    `$1f_auto,q_auto,c_fill,w_${width},h_${height}/`);
