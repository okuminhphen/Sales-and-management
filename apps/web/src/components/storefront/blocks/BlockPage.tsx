import type { ComponentType } from "react";
import type { BlockOf, CardLayout, StorefrontBlock, StorefrontPage } from "../../../services/storefrontPage";
import CategoriesBlock from "./CategoriesBlock";
import CompareBlock from "./CompareBlock";
import FinderBlock from "./FinderBlock";
import HeroBlock from "./HeroBlock";
import PickupBlock from "./PickupBlock";
import ProductsBlock from "./ProductsBlock";
import SearchBlock from "./SearchBlock";
import StoryBlock from "./StoryBlock";
import "./blocks.scss";

type BlockProps<T extends StorefrontBlock["type"]> = { block: BlockOf<T>; shopName: string; image?: string; layout: CardLayout };
/** The only place that knows how a block looks. A type missing here is left out, so a new one never breaks an open tab. */
const blocks: { [T in StorefrontBlock["type"]]?: ComponentType<BlockProps<T>> } = {
  hero: HeroBlock, search: SearchBlock, categories: CategoriesBlock, products: ProductsBlock, finder: FinderBlock,
  compare: CompareBlock, story: StoryBlock, pickup: PickupBlock,
};

/** The home page as its shop arranged it. */
const BlockPage = ({ page, shopName }: { page: StorefrontPage; shopName: string }) => (
  <div className="hs-block-page">
    {!page.home.some(({ type }) => type === "hero") && <h1 className="hs-block-page__name">{shopName}</h1>}
    {page.home.map((block, index) => {
      const Block = blocks[block.type] as ComponentType<BlockProps<typeof block.type>> | undefined;
      return Block && <Block block={block as never} image={"imageAssetId" in block && block.imageAssetId ? page.images?.[block.imageAssetId] : undefined} key={`${block.type}-${index}`} layout={page.listing.layout} shopName={shopName} />;
    })}
  </div>
);

export default BlockPage;
