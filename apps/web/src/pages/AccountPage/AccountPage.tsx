import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { toast } from "react-toastify";

import FormField from "../../components/storefront/FormField";
import { Button, FeedbackState, Surface } from "../../components/ui";
import { useShop } from "../../providers/ShopProvider";
import { getUserById } from "../../services/userService";
import { useAppDispatch } from "../../store/hooks";
import {
  updatePasswordThunk,
  updateUserThunk,
} from "../../store/slices/userSlice";
import { Link, useParams } from "react-router-dom";
import { storeStudioEnabled } from "../../services/storeStudio";
import { prepareProfileUpdate, validatePassword, type ProfileFields, type ProfileErrors, type PasswordErrors } from "./accountForm";

import "./AccountPage.scss";

type AccountForm = {
  username: string;
  fullname: string;
  email: string;
  phone: string;
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
};

const EMPTY_FORM: AccountForm = {
  username: "",
  fullname: "",
  email: "",
  phone: "",
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
};

const AccountFormPage = ({ userId }: { userId: string | undefined }) => {
  const { isHappyshop } = useShop();
  const dispatch = useAppDispatch();
  const [userInfo, setUserInfo] = useState<AccountForm>(EMPTY_FORM);
  const [baseline, setBaseline] = useState<ProfileFields>({ fullname: "", phone: "" });
  const [profileErrors, setProfileErrors] = useState<ProfileErrors>({});
  const [passwordErrors, setPasswordErrors] = useState<PasswordErrors>({});
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [profileFailure, setProfileFailure] = useState<string | null>(null);
  const [passwordFailure, setPasswordFailure] = useState<string | null>(null);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const active = useRef(false);
  const profileSubmitting = useRef(false);
  const passwordSubmitting = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const loadProfile = async () => {
      if (!userId) {
        setLoadError("Không xác định được tài khoản.");
        setLoading(false);
        return;
      }

      setLoading(true);
      setLoadError(null);
      try {
        const { data } = await getUserById(userId);
        if (!active) return;
        setUserInfo({
          username: data.DT.username ?? "",
          fullname: data.DT.fullname ?? "",
          email: data.DT.email ?? "",
          phone: data.DT.phone ?? "",
          currentPassword: "",
          newPassword: "",
          confirmPassword: "",
        });
        setBaseline({ fullname: data.DT.fullname ?? "", phone: data.DT.phone ?? "" });
      } catch {
        if (active) setLoadError("Không thể tải thông tin tài khoản. Vui lòng thử lại.");
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadProfile();
    return () => { active = false; };
  }, [userId, loadAttempt]);

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const field = event.target.name as keyof AccountForm;
    setUserInfo((current) => ({ ...current, [field]: event.target.value }));
    if (field === "currentPassword" || field === "newPassword" || field === "confirmPassword") {
      setPasswordErrors((current) => ({ ...current, [field]: undefined }));
      setPasswordFailure(null);
      setPasswordMessage(null);
    } else if (field === "fullname" || field === "phone") {
      setProfileErrors(current => ({ ...current, [field]: undefined }));
      setProfileFailure(null);
      setProfileMessage(null);
    }
  };

  const handleUpdateProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!userId || profileSubmitting.current) return;
    const { updatedData, errors } = prepareProfileUpdate(userInfo, baseline);
    setProfileErrors(errors);
    setProfileFailure(null);
    setProfileMessage(null);
    if (Object.keys(errors).length) return;
    if (!Object.keys(updatedData).length) { setProfileMessage("Thông tin chưa thay đổi."); return; }
    profileSubmitting.current = true;
    setSavingProfile(true);
    try {
      const saved = await dispatch(updateUserThunk({ userId, updatedData })).unwrap();
      if (!active.current) return;
      const next = { fullname: saved.fullname ?? "", phone: saved.phone ?? "" };
      setUserInfo(current => ({ ...current, ...next }));
      setBaseline(next);
      setProfileMessage("Thông tin cá nhân đã được cập nhật.");
      toast.success("Thông tin cá nhân đã được cập nhật.");
    } catch (failure) {
      if (active.current) setProfileFailure(typeof failure === "string" ? failure : "Không thể cập nhật thông tin. Vui lòng thử lại.");
    } finally {
      profileSubmitting.current = false;
      if (active.current) setSavingProfile(false);
    }
  };

  const handleUpdatePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (passwordSubmitting.current) return;
    const errors = validatePassword(userInfo);
    setPasswordErrors(errors);
    setPasswordFailure(null);
    setPasswordMessage(null);
    if (Object.keys(errors).length > 0 || !userId) return;
    passwordSubmitting.current = true;
    setSavingPassword(true);
    try {
      await dispatch(updatePasswordThunk({
        userId,
        updatedPassword: {
          currentPassword: userInfo.currentPassword,
          newPassword: userInfo.newPassword,
          confirmPassword: userInfo.confirmPassword,
        },
      })).unwrap();
      if (!active.current) return;
      setUserInfo((current) => ({
        ...current,
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      }));
      setPasswordMessage("Mật khẩu đã được cập nhật.");
      toast.success("Mật khẩu đã được cập nhật.");
    } catch (failure) {
      if (active.current) setPasswordFailure(typeof failure === "string" ? failure : "Không thể cập nhật mật khẩu. Vui lòng thử lại.");
    } finally {
      passwordSubmitting.current = false;
      if (active.current) setSavingPassword(false);
    }
  };

  if (loading) {
    return <FeedbackState state="loading" title="Đang tải tài khoản" message="Thông tin của bạn đang được chuẩn bị." />;
  }

  if (loadError) {
    return <FeedbackState state="error" title="Không tải được tài khoản" message={loadError} action={<Button onClick={() => setLoadAttempt(attempt => attempt + 1)}>Thử tải lại tài khoản</Button>} />;
  }

  return (
    <main className="hs-account-page">
      <header className="hs-account-page__header">
        <p className="hs-account-page__eyebrow">Tài khoản</p>
        <h1>Thông tin của bạn</h1>
        <p>Quản lý hồ sơ mua sắm và bảo mật tài khoản tại một nơi.</p>
          {storeStudioEnabled && isHappyshop && <Link to="/studio">Cửa hàng của tôi →</Link>}
      </header>

      <div className="hs-account-page__grid">
        <Surface as="section" className="hs-account-page__card" elevation="raised">
          <div className="hs-account-page__card-heading">
            <p>Hồ sơ khách hàng</p>
            <h2>Thông tin cá nhân</h2>
          </div>
          <form noValidate className="hs-account-page__form" onSubmit={handleUpdateProfile} aria-busy={savingProfile}>
            <FormField disabled label="Tên đăng nhập" name="username" value={userInfo.username} />
            <FormField disabled={savingProfile} error={profileErrors.fullname} maxLength={255} label="Họ và tên" name="fullname" onChange={handleInputChange} placeholder="Nhập họ và tên" value={userInfo.fullname} />
            <FormField disabled={savingProfile} error={profileErrors.phone} maxLength={30} label="Số điện thoại" name="phone" onChange={handleInputChange} placeholder="Nhập số điện thoại" type="tel" value={userInfo.phone} />
            <FormField disabled label="Email" name="email" type="email" value={userInfo.email} />
            <div className="hs-account-page__actions">
              {profileFailure && <p role="alert">{profileFailure}</p>}
              {profileMessage && <p role="status">{profileMessage}</p>}
              <Button loading={savingProfile} type="submit">Lưu thông tin</Button>
            </div>
          </form>
        </Surface>

        <Surface as="section" className="hs-account-page__card" elevation="raised">
          <div className="hs-account-page__card-heading">
            <p>Bảo mật</p>
            <h2>Đổi mật khẩu</h2>
          </div>
          <form noValidate className="hs-account-page__password-form" onSubmit={handleUpdatePassword} aria-busy={savingPassword}>
            <FormField disabled={savingPassword} maxLength={128} autoComplete="current-password" error={passwordErrors.currentPassword} label="Mật khẩu hiện tại" name="currentPassword" onChange={handleInputChange} type="password" value={userInfo.currentPassword} />
            <FormField disabled={savingPassword} maxLength={128} autoComplete="new-password" error={passwordErrors.newPassword} helperText="Từ 8 đến 128 ký tự." label="Mật khẩu mới" name="newPassword" onChange={handleInputChange} type="password" value={userInfo.newPassword} />
            <FormField disabled={savingPassword} maxLength={128} autoComplete="new-password" error={passwordErrors.confirmPassword} label="Xác nhận mật khẩu mới" name="confirmPassword" onChange={handleInputChange} type="password" value={userInfo.confirmPassword} />
            {passwordFailure && <p role="alert">{passwordFailure}</p>}
            {passwordMessage && <p role="status">{passwordMessage}</p>}
            <Button loading={savingPassword} type="submit" variant="secondary">Cập nhật mật khẩu</Button>
          </form>
        </Surface>
      </div>
    </main>
  );
};

const AccountPage = () => {
  const { userId } = useParams();
  return <AccountFormPage key={userId} userId={userId} />;
};

export default AccountPage;
