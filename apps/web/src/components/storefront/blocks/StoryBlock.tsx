import type { BlockOf } from "../../../services/storefrontPage";
import BlockSection from "./BlockSection";

const StoryBlock = ({ block: { title, text } }: { block: BlockOf<"story"> }) => (
  <BlockSection name="story" title={title}>
    {text.split(/\n{2,}/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
  </BlockSection>
);

export default StoryBlock;
