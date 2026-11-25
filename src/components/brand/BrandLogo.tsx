import Image from "next/image";

type BrandLogoProps = {
  className?: string;
  tone?: "default" | "inverse";
};

export function BrandLogo({ className = "", tone = "default" }: BrandLogoProps) {
  const surface =
    tone === "inverse"
      ? "rounded-xl bg-white p-1 shadow-sm"
      : "rounded-xl bg-white";

  return (
    <span
      className={`inline-flex h-12 w-40 shrink-0 items-center justify-center overflow-hidden ${surface} ${className}`.trim()}
    >
      <Image
        src="/images/Logo.webp"
        alt="Dairybuy"
        width={680}
        height={384}
        sizes="160px"
        priority
        className="h-full w-full object-cover object-center"
      />
    </span>
  );
}
