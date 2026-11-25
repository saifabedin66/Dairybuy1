import Image, { type ImageProps } from "next/image";

type EditorialImageProps = Omit<ImageProps, "className"> & {
  aspectClass?: string;
  frameClassName?: string;
  imageClassName?: string;
};

export function EditorialImage({
  aspectClass = "aspect-square",
  frameClassName = "",
  imageClassName = "",
  alt,
  ...props
}: EditorialImageProps) {
  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#F0F9FF] ${aspectClass} ${frameClassName}`.trim()}
    >
      <Image
        alt={alt}
        className={`h-full w-full object-cover ${imageClassName}`.trim()}
        {...props}
      />
    </div>
  );
}
