import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAppSelector } from "../../store/hooks";
import { DraftEditor } from "./DraftEditor";
import { PortfolioPage } from "./PortfolioPage";
import type { Preferences } from "./designGuide";
import "./StoreStudio.scss";

export default function StoreStudio() {
  const { storeId } = useParams();
  const epoch = useAppSelector((state) => state.user.sessionEpoch);
  const accountId = useAppSelector((state) => state.user.currentUser?.accountId);
  const [initial, setInitial] = useState<{ epoch: number; id: string; choice: Preferences }>();
  useEffect(() => {
    // BrowserRouter may commit the new URL after the intake state update.
    // Consume only once the editor has mounted, or drop it on session change.
    if (initial && (initial.id === storeId || initial.epoch !== epoch)) setInitial(undefined);
  }, [storeId, epoch, initial]);
  return (
    <main className="hs-studio">
      <header>
        <Link to="/">HappyShop</Link>
        {storeId && <Link to="/studio">← Cửa hàng của tôi</Link>}
        <span>Studio</span>
      </header>
      {storeId
        ? <DraftEditor key={epoch + "-" + storeId} storeId={storeId} accountId={accountId}
            start={initial?.id === storeId && initial.epoch === epoch ? initial.choice : undefined} />
        : <PortfolioPage key={epoch} accountId={accountId} onSuggest={(id, choice) => setInitial({ epoch, id, choice })} />}
    </main>
  );
}
