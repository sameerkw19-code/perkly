// "My Library" (הספרייה שלי): Perkly for Libraries' mark and the screen's name.

type T = (key: string, vars?: Record<string, string | number>) => string;

export function LibraryBrand({ t, href = "/library" }: { t: T; href?: string }) {
  return (
    <a className="mylib-brand" href={href} aria-label={t("myLibrary")}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a small static mark */}
      <img className="mylib-mark" src="/library/mark.png" alt="" width={40} height={40} />
      <span className="mylib-name"><strong>{t("myLibrary")}</strong><small>Perkly for Libraries</small></span>
    </a>
  );
}

/** The full logo (the sign-in page). */
export function LibraryLogo({ size = 200 }: { size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element -- a static logo
  return <img className="mylib-logo" src="/library/logo.png" alt="Perkly for Libraries" width={size} height={Math.round(size * 0.937)} />;
}
