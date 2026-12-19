import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";
import { LOCALE_COOKIE, isLocale, localeFromHeader } from "./config";

export default getRequestConfig(async () => {
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  // Without a choice saved on this browser, the phone's own language (a recipient opening the tracking link).
  const locale = isLocale(c) ? c : localeFromHeader((await headers()).get("accept-language"));
  return {
    locale,
    timeZone: "Europe/Chisinau",
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
