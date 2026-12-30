import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge needs to know our custom font-size tokens
 * (text-display / text-headline / text-title / text-body / text-label / text-mono)
 * are font-size utilities, not text-color utilities. Otherwise it strips
 * text-fg-on-accent when text-title appears later in the className.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: ["display", "headline", "title", "body", "label", "mono"],
        },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const getFileExtension = (filename: string) => {
  return filename
    .slice(((filename.lastIndexOf(".") - 1) >>> 0) + 2)
    .toLowerCase();
};

export const isImage = (filename: string) => {
  const ext = getFileExtension(filename);
  return ["jpg", "jpeg", "png", "gif", "webp"].includes(ext);
};

export const isPDF = (filename: string) => {
  return getFileExtension(filename) === "pdf";
};
