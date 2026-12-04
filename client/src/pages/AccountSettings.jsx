import AppLayout from "../components/AppLayout";
import { useAuth } from "../context/AuthContext";
import { ProfilePhotoCard, ChangePasswordCard, DeleteAccountCard } from "../components/AccountSections";

// Account settings for every role (owners and admins have no Profile &
// Preferences page): picture, password, delete.
export default function AccountSettings() {
  const { user } = useAuth();
  return (
    <AppLayout>
      <h2 className="kk-page-title">Account settings</h2>
      <p className="kk-page-subtitle">{user?.email}</p>
      <ProfilePhotoCard />
      <ChangePasswordCard />
      <DeleteAccountCard />
    </AppLayout>
  );
}
