import { useEffect, useMemo, useRef, useState } from "react";
import { productProblem, storeProducts, type ProductSchema, type ProductStatus, type StoreProduct } from "../../services/storeProductService";
import { unsavedForm } from "../../utils/unsavedForm";
import { emptyForm, formOf, placeOf, problemText, withKinds, writeOf, type Problems, type ProductForm } from "./productForm";

/** `version` is the one the text was typed for, so saving old text over a newer product is refused. */
type Unsaved = { form: ProductForm; version?: string };
type Failure = { code?: string; message: string };
export const NEW_PRODUCT = "new";

/** Opens one product, holds what is typed, and saves it. `id` is NEW_PRODUCT until the first save. */
export function useProductEditor({ id, accountId, onCreated }: { id: string; accountId?: string; onCreated: (id: string) => void }) {
  const kept = useMemo(() => unsavedForm<Unsaved>(`product:${id}`, accountId,
    ({ form }) => typeof form?.name === "string" && typeof form.skus === "object" && typeof form.axes === "object"), [id, accountId]);
  const [product, setProduct] = useState<StoreProduct>();
  const [form, setForm] = useState<ProductForm>();
  const [version, setVersion] = useState<string>();
  const [unsaved, setUnsaved] = useState(false);
  const [reopened, setReopened] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loadFailure, setLoadFailure] = useState<Failure>();
  const [schema, setSchema] = useState<ProductSchema & { categoryId: string }>();
  const [schemaFailure, setSchemaFailure] = useState<Failure>();
  const [files, setFiles] = useState<File[]>([]);
  const [problems, setProblems] = useState<Problems>({});
  const [failure, setFailure] = useState<Failure>();
  const [pictureFailure, setPictureFailure] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const loadedId = useRef<string>(undefined);
  const alive = useRef(true);
  const saving = useRef(false);
  const sending = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  useEffect(() => {
    // A product that was just created is already here.
    if (loadedId.current === id) return;
    const controller = new AbortController();
    const show = (saved?: StoreProduct) => {
      const previous = kept.read();
      loadedId.current = id;
      setProduct(saved);
      setForm(previous?.form ?? (saved ? formOf(saved) : emptyForm));
      setVersion(previous?.version ?? saved?.version);
      setUnsaved(previous !== null);
      setReopened(previous !== null);
    };
    setForm(undefined); setLoadFailure(undefined); setFailure(undefined); setProblems({}); setFiles([]); setPictureFailure(false); setDone(false);
    if (id === NEW_PRODUCT) show();
    else storeProducts.read(id, controller.signal).then((saved) => { if (!controller.signal.aborted) show(saved); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setLoadFailure(productProblem(cause)); });
    return () => controller.abort();
  }, [id, attempt, kept]);

  const categoryId = form?.categoryId;
  const [schemaAttempt, setSchemaAttempt] = useState(0);
  useEffect(() => {
    if (!categoryId) return;
    const controller = new AbortController();
    setSchemaFailure(undefined);
    storeProducts.schema(categoryId, controller.signal).then((next) => {
      if (controller.signal.aborted) return;
      setSchema({ ...next, categoryId });
      setForm((current) => current && withKinds(current, next.kinds));
    }).catch((cause: unknown) => { if (!controller.signal.aborted) setSchemaFailure(productProblem(cause)); });
    return () => controller.abort();
  }, [categoryId, schemaAttempt]);

  useEffect(() => { if (unsaved && form) kept.save({ form, version }); }, [unsaved, form, version, kept]);
  useEffect(() => {
    if (!unsaved && files.length === 0) return;
    // The text survives a reload, chosen pictures and a closed tab do not.
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved, files.length]);

  const ready = schema !== undefined && schema.categoryId === categoryId;
  const kind = ready ? schema.kinds.find(({ code }) => code === form?.kind) : undefined;

  const change = (next: ProductForm, ...places: string[]) => {
    setForm(next); setUnsaved(true); setDone(false);
    setProblems((current) => Object.fromEntries(Object.entries(current).filter(([place]) => !places.includes(place))));
  };
  const stopAt = (found: Problems) => {
    setProblems(found);
    setFailure({ message: "Một số thông tin chưa đúng. Kiểm tra các ô được đánh dấu." });
  };
  /** Pictures belong to a product that exists, so they always follow the save. */
  const sendPictures = async (productId: string) => {
    if (files.length === 0 || sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      await storeProducts.replaceImages(productId, files);
      if (!alive.current) return;
      setFiles([]); setPictureFailure(false);
      const fresh = await storeProducts.read(productId).catch(() => undefined);
      if (alive.current && fresh) setProduct(fresh);
    } catch { if (alive.current) setPictureFailure(true); }
    finally { sending.current = false; if (alive.current) setBusy(false); }
  };

  const save = async (status: ProductStatus) => {
    if (!form || busy || saving.current || (form.categoryId && !ready)) return;
    setDone(false);
    if (!kind) {
      return stopAt({ ...(form.categoryId ? {} : { categoryId: "Chọn danh mục của sản phẩm." }),
        ...(form.categoryId ? { productKind: "Chọn loại hàng." } : {}) });
    }
    const { body, problems: unreadable, skuKeys } = writeOf(form, kind, status, version);
    if (Object.keys(unreadable).length > 0) return stopAt(unreadable);
    saving.current = true;
    setBusy(true); setFailure(undefined); setProblems({});
    try {
      const saved = await storeProducts.save(body, product?.id);
      kept.clear();
      if (!alive.current) return;
      loadedId.current = saved.id;
      setProduct(saved); setForm(formOf(saved)); setVersion(saved.version); setUnsaved(false); setReopened(false); setDone(true);
      if (!product) onCreated(saved.id);
      await sendPictures(saved.id);
    } catch (cause) {
      if (!alive.current) return;
      const { code, message, details, sure } = productProblem(cause);
      setProblems(Object.fromEntries(details.map((detail) => [placeOf(detail.path, body, skuKeys), problemText(detail)]).reverse()));
      setFailure({ code, message: sure ? message : product
        ? "Mất kết nối khi đang lưu. Nội dung vẫn còn ở đây, hãy bấm lưu lại."
        : "Chưa rõ sản phẩm đã được lưu chưa. Kiểm tra danh sách sản phẩm trước khi bấm lưu lại." });
    } finally { saving.current = false; if (alive.current) setBusy(false); }
  };

  return {
    /** The fields of the chosen category are not known yet, so nothing can be checked or saved. */
    waiting: Boolean(categoryId) && !ready,
    product, form, kind, schema: ready ? schema : undefined, schemaFailure, loadFailure, files, problems, failure, pictureFailure, done, busy, reopened, unsaved,
    change, save, sendPictures,
    chooseFiles: (next: File[]) => { setFiles(next); setPictureFailure(false); setDone(false); },
    retrySchema: () => setSchemaAttempt((value) => value + 1),
    /** Forgets what was typed and opens the product as it is on the server. */
    startOver: () => { kept.clear(); loadedId.current = undefined; setAttempt((value) => value + 1); },
    /** Stock changes beside the form, so what is typed stays. */
    refreshStock: async () => {
      if (!product) return;
      const fresh = await storeProducts.read(product.id).catch(() => undefined);
      if (alive.current && fresh) setProduct(fresh);
    },
  };
}
export type ProductEditorState = ReturnType<typeof useProductEditor>;
