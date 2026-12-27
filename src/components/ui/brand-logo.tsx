import Image from "next/image";

/** Logo Brand di alas putih, atau dua huruf namanya di warna Brand kalau belum punya logo. */
export function BrandLogo({
  brand,
  className = "size-9 rounded-[11px] border border-[var(--line)] text-[12px]",
}: {
  brand: { name: string; logoUrl: string | null; primaryColor: string };
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center overflow-hidden font-bold text-white ${className}`}
      style={{ backgroundColor: brand.logoUrl ? "#fff" : brand.primaryColor }}
    >
      {brand.logoUrl ? (
        <Image
          src={brand.logoUrl}
          alt=""
          width={56}
          height={56}
          className="size-full object-contain"
        />
      ) : (
        brand.name.slice(0, 2).toUpperCase()
      )}
    </span>
  );
}
