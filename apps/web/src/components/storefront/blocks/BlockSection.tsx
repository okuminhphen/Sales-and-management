import { useId, type ReactNode } from "react";
import { Button } from "../../ui";

/** The frame of a block with a title. A block that failed says so in place and leaves the rest of the page alone. */
const BlockSection = ({ title, name, aside, loading = false, retry, children }: {
  title: string; name: string; aside?: ReactNode; loading?: boolean; retry?: () => void; children?: ReactNode;
}) => {
  const id = useId();
  return (
    <section aria-busy={loading} aria-labelledby={id} className={`hs-block hs-block--${name}`}>
      <header className="hs-block__heading"><h2 id={id}>{title}</h2>{aside}</header>
      {retry ? <div className="hs-block__failed" role="alert"><p>Chưa tải được phần này.</p>
        <Button aria-label={`Tải lại: ${title}`} onClick={retry} size="sm" variant="secondary">Tải lại</Button></div> : children}
    </section>
  );
};

export default BlockSection;
