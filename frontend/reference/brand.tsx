import Link from "next/link";
export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <img className={className} src="/landing/icon.svg" width="32" height="32" alt="" />
  );
}
export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="PortaGraph — на главную">
      <BrandMark />
      <span translate="no">PortaGraph</span>
    </Link>
  );
}
