import { useState } from "react";
import { photoUrl } from "../../../services/photoUrl";
import type { BlockOf } from "../../../services/storefrontPage";
import BlockSection from "./BlockSection";

const StoryBlock = ({ block: { title, text, imageAlt }, image }: { block: BlockOf<"story">; image?: string }) => {
  const [broken, setBroken] = useState<string>();
  return <BlockSection name="story" title={title}>
    {image && image !== broken && <img src={photoUrl(image, 960, 640)} width="960" height="640" alt={imageAlt ?? ""}
      loading="lazy" onError={() => setBroken(image)} />}
    {text.split(/\n{2,}/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
  </BlockSection>;
};

export default StoryBlock;
