import { createContext, useContext, useEffect, useState } from "react";
import api from "../api/axios";
import { disconnectSocket } from "../realtime/socket";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [restaurant, setRestaurant] = useState(null);
  // Only "loading" when there is a saved session to restore
  const [loading, setLoading] = useState(() => !!localStorage.getItem("kk_token"));

  // Restore the session when the page is refreshed
  useEffect(() => {
    const token = localStorage.getItem("kk_token");
    if (!token) return;
    api
      .get("/auth/me")
      .then(({ data }) => {
        setUser(data.user);
        setRestaurant(data.restaurant || null);
      })
      .catch(() => localStorage.removeItem("kk_token"))
      .finally(() => setLoading(false));
  }, []);

  const saveSession = (data) => {
    localStorage.setItem("kk_token", data.token);
    setUser(data.user);
    setRestaurant(data.restaurant || null);
    return data.user;
  };

  const login = async (email, password) => {
    const { data } = await api.post("/auth/login", { email, password });
    return saveSession(data);
  };

  const registerUser = async (payload) => {
    const { data } = await api.post("/auth/register", payload);
    return saveSession(data);
  };

  const registerOwner = async (payload) => {
    const { data } = await api.post("/auth/register-owner", payload);
    return saveSession(data);
  };

  // Forgot-password link → new password → logged straight in
  const resetPassword = async (token, password) => {
    const { data } = await api.post(`/auth/reset-password/${token}`, { password });
    return saveSession(data);
  };

  // Changing the password signs out other sessions; this one gets a new token
  const changePassword = async (currentPassword, password) => {
    const { data } = await api.put("/auth/me", { currentPassword, password });
    localStorage.setItem("kk_token", data.token);
    disconnectSocket(); // the live connection logs back in with the new token
    setUser(data.user);
    return data.user;
  };

  const deleteAccount = async (password) => {
    await api.delete("/auth/me", { data: { password } });
    logout();
  };

  const logout = () => {
    localStorage.removeItem("kk_token");
    disconnectSocket(); // stop live updates for the old account
    setUser(null);
    setRestaurant(null);
  };

  // M1-3 — called after PUT /auth/me so the cached user reflects new
  // dietary preferences/allergies without a full page refresh.
  const updateUser = (updatedUser) => setUser(updatedUser);

  return (
    <AuthContext.Provider
      value={{
        user,
        restaurant,
        loading,
        login,
        registerUser,
        registerOwner,
        logout,
        updateUser,
        resetPassword,
        changePassword,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

// The hook lives next to its provider on purpose (imported app-wide)
// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);