import "react-native-url-polyfill/auto";
import "./webCrypto";
import { createClient } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { authConfigured, supabaseKey, supabaseURL } from "./config";
import { isMac } from "./layout";
import { createFallbackVault, createSessionStorage } from "./secureStorage";
function publicKeyOnly(key: string) {
  if (key.startsWith("sb_publishable_")) return true;
  try {
    return (
      JSON.parse(atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")))
        .role === "anon"
    );
  } catch {
    return false;
  }
}
if (
  authConfigured &&
  (!publicKeyOnly(supabaseKey) || !supabaseURL.startsWith("https://"))
)
  throw new Error(
    "手机端仅接受 HTTPS Supabase 地址及 publishable / anon 公共密钥。",
  );
// Only a Mac build can lack the keychain; on iPhone and Android a failure stays an error.
const macVault = isMac ? createFallbackVault(SecureStore) : null;
/** False when this Mac build has no keychain, so signing in lasts until the app quits. */
export const sessionPersists = async () =>
  macVault ? macVault.persists() : true;
export const supabase = authConfigured
  ? createClient(supabaseURL, supabaseKey, {
      auth: {
        storage:
          Platform.OS === "web"
            ? undefined
            : createSessionStorage(macVault?.vault ?? SecureStore),
        autoRefreshToken: true,
        persistSession: Platform.OS !== "web",
        detectSessionInUrl: false,
        flowType: "pkce",
      },
    })
  : null;
