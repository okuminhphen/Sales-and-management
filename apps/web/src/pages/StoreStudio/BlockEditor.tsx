import { useEffect, useRef, useState } from "react";
import { FaArrowDown, FaArrowUp, FaTrash } from "react-icons/fa";
import { useLoaded } from "../../components/storefront/blocks/useLoaded";
import { Button, IconButton } from "../../components/ui";
import { getProductCategories } from "../../services/productService";
import { palettes, type StoreDraft } from "../../services/storeStudio";
import type { StorefrontPage } from "../../services/storefrontPage";
import { BlockFields, Choice } from "./BlockFields";
import { OrderedPicks } from "./GoodsPicker";
import { addable, blockNames, cardLayouts, detailLayouts, fontPairs, maxBlocks, move, newBlock, problemAt, type BlockType, type Problem } from "./pageEditing";

type Props = {
  draft: StoreDraft; page: StorefrontPage; problems: Problem[]; onChange: (page: StorefrontPage) => void;
  /** The open block. The parent opens one when something in it needs work. */
  open: number | null; onOpen: (index: number | null) => void;
};

/** Everything about a page that its owner decides, block by block. */
export function BlockEditor({ draft, page, problems, onChange, open, onOpen }: Props) {
  const { data: groups = [], failed, retry } = useLoaded(draft.storeId, (signal) => getProductCategories(signal, `/stores/${encodeURIComponent(draft.storeId)}`));
  // Keep the field (and any upload) with its block, without putting editor keys in saved pages.
  const [keys, setKeys] = useState(() => Array.from({ length: maxBlocks }, (_, index) => index));
  const [said, setSaid] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const jump = useRef<number | null>(null);
  const { home, listing } = page;
  useEffect(() => {
    if (jump.current === null) return;
    list.current?.querySelectorAll<HTMLElement>("[data-block]")[jump.current]?.focus();
    jump.current = null;
  });

  const change = (blocks: StorefrontPage["home"]) => onChange({ ...page, home: blocks });
  const shift = (from: number, to: number) => {
    setKeys(move(keys, from, to));
    change(move(home, from, to));
    setSaid(`${blockNames[home[from].type]} ở vị trí ${to + 1} trên ${home.length}.`);
    jump.current = to;
    if (open === from) onOpen(to);
    else if (open === to) onOpen(from);
  };
  const remove = (index: number) => {
    setKeys(move(keys, index, keys.length - 1));
    change(home.filter((_block, place) => place !== index));
    setSaid(`Đã bỏ ${blockNames[home[index].type].toLowerCase()}.`);
    jump.current = Math.max(0, index - 1);
    onOpen(open === null || open === index ? null : open > index ? open - 1 : open);
  };
  const add = (type: BlockType) => {
    change([...home, newBlock(type, draft)]);
    jump.current = home.length;
    onOpen(home.length);
  };
  const types = addable(page, draft);

  return <>
    <h3>Trang chủ</h3>
    {failed && <p role="alert">Chưa tải được nhóm hàng. <Button onClick={retry} size="sm" variant="ghost">Thử lại</Button></p>}
    <ol className="studio-blocks" ref={list}>
      {home.map((block, index) => {
        const name = blockNames[block.type];
        const wrong = problems.some(({ path }) => path[0] === "home" && path[1] === index);
        return <li data-wrong={wrong || undefined} key={keys[index]}>
          <div className="studio-blocks__head">
            <button aria-expanded={open === index} data-block onClick={() => onOpen(open === index ? null : index)} type="button">
              <strong>{name}</strong>{" "}<small>{wrong ? "Cần sửa" : block.title}</small>
            </button>
            <IconButton disabled={index === 0} label={`Đưa ${name} lên`} onClick={() => shift(index, index - 1)} size="sm"><FaArrowUp /></IconButton>
            <IconButton disabled={index === home.length - 1} label={`Đưa ${name} xuống`} onClick={() => shift(index, index + 1)} size="sm"><FaArrowDown /></IconButton>
            <IconButton disabled={home.length === 1} label={`Bỏ ${name}`} onClick={() => remove(index)} size="sm"><FaTrash /></IconButton>
          </div>
          {open === index && <div className="studio-blocks__fields">
            <BlockFields block={block} draft={draft} groups={groups} index={index} onChange={(next) => change(home.map((item, place) => place === index ? next : item))} problems={problems} />
          </div>}
        </li>;
      })}
    </ol>
    <p aria-live="polite" className="studio-quiet">{said}</p>
    {types.length > 0 ? <label>Thêm khối
      <select onChange={(event) => { if (event.target.value) add(event.target.value as BlockType); }} value="">
        <option value="">Chọn khối muốn thêm</option>
        {types.map((type) => <option key={type} value={type}>{blockNames[type]}</option>)}
      </select>
    </label> : <p>Trang chủ có tối đa {maxBlocks} khối.</p>}

    <h3>Màu và chữ</h3>
    <div className="studio-pair">
      <Choice error={problemAt(problems, "palette")} label="Màu chủ đạo" onChange={(palette) => onChange({ ...page, palette })} options={palettes} value={page.palette} />
      <Choice error={problemAt(problems, "fontPair")} label="Kiểu chữ" onChange={(fontPair) => onChange({ ...page, fontPair })} options={fontPairs} value={page.fontPair} />
    </div>
    <h3>Danh sách và chi tiết</h3>
    <div className="studio-pair">
      <Choice error={problemAt(problems, "listing", "layout")} label="Thẻ sản phẩm" onChange={(layout) => onChange({ ...page, listing: { ...listing, layout } })} options={cardLayouts} value={listing.layout} />
      <Choice error={problemAt(problems, "detail", "layout")} label="Trang chi tiết" onChange={(layout) => onChange({ ...page, detail: { layout } })} options={detailLayouts} value={page.detail.layout} />
    </div>
    {draft.fields.length > 0 && <OrderedPicks add="Thêm bộ lọc" error={problemAt(problems, "listing", "facets")} empty="Danh sách chỉ lọc theo nhóm và giá." label="Bộ lọc" onChange={(facets) => onChange({ ...page, listing: { ...listing, facets } })}
      options={draft.fields.map(({ code, label }) => ({ id: code, label }))} value={listing.facets} />}
  </>;
}
