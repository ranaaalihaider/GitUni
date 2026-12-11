import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

const PROTECTED_PREFIXES = [
  "/repositories",
  "/settings",
  "/onboarding",
  "/compare",
  "/analyses",
  "/admin",
];

const AUTH_PAGES = ["/login", "/register"];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function createProxySupabase(request: NextRequest, response: NextResponse) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });
}

export async function proxy(request: NextRequest) {
  const response = NextResponse.next({ request });
  const supabase = createProxySupabase(request, response);
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  const { pathname } = request.nextUrl;

  if (!user) {
    if (isProtectedPath(pathname)) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return response;
  }

  if (!user.email_confirmed_at && isProtectedPath(pathname)) {
    return NextResponse.redirect(new URL("/verify-email", request.url));
  }

  const { data: statusData } = await supabase.rpc("get_my_account_status");
  if (statusData === "disabled" && pathname !== "/account-disabled") {
    return NextResponse.redirect(new URL("/account-disabled", request.url));
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarding_completed")
    .eq("id", user.id)
    .maybeSingle();

  const onboarded = Boolean(profile?.onboarding_completed);

  if (AUTH_PAGES.includes(pathname)) {
    const dest = onboarded ? "/repositories" : "/onboarding/category";
    return NextResponse.redirect(new URL(dest, request.url));
  }

  if (!onboarded && isProtectedPath(pathname) && !pathname.startsWith("/onboarding")) {
    return NextResponse.redirect(new URL("/onboarding/category", request.url));
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
