import { type FormEvent, useId, useState } from "react";
import { FaSearch } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import type { BlockOf } from "../../../services/storefrontPage";
import { Button } from "../../ui";

const SearchBlock = ({ block }: { block: BlockOf<"search"> }) => {
  const id = useId();
  const navigate = useNavigate();
  const [words, setWords] = useState("");
  const search = (event: FormEvent) => {
    event.preventDefault();
    const text = words.trim();
    navigate(text ? `/products?${new URLSearchParams({ search: text })}` : "/products");
  };
  return (
    <section className="hs-block hs-block--search">
      <form onSubmit={search} role="search">
        <label htmlFor={id}>{block.title}</label>
        <div className="hs-block__field">
          <input id={id} maxLength={100} onChange={(event) => setWords(event.target.value)} placeholder="Tên sản phẩm..." type="search" value={words} />
          <Button aria-label="Tìm kiếm" size="lg" type="submit"><FaSearch aria-hidden="true" /></Button>
        </div>
      </form>
    </section>
  );
};

export default SearchBlock;
