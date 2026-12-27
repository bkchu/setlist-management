import { useState } from "react";
import { useDropzone } from "react-dropzone";
import { uploadSongFile } from "@/lib/storage";
import { toast } from "sonner";
import { Loader2, UploadCloudIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSongs } from "@/hooks/use-songs";
import { SongFile } from "@/types";
import { useAuth } from "@/hooks/use-auth";

interface SongFileUploaderProps {
  songId: string;
  onUploadComplete: (newFile: SongFile) => void;
}

export function SongFileUploader({
  songId,
  onUploadComplete,
}: SongFileUploaderProps) {
  const [isUploading, setIsUploading] = useState(false);
  const { songs, updateSong } = useSongs();
  const { user } = useAuth();
  const song = songs.find((s) => s.id === songId);

  const onDrop = async (acceptedFiles: File[]) => {
    if (!song) {
      toast.error("This song is no longer in your library.");
      return;
    }
    if (!user) {
      toast.error("Sign in first, then upload the chart.");
      return;
    }
    if (!user.organizationId) {
      toast.error("Join or create a team first, then upload the chart.");
      return;
    }

    if (acceptedFiles.length === 0) {
      return;
    }

    const file = acceptedFiles[0];
    setIsUploading(true);

    try {
      const filePath = await uploadSongFile({
        organizationId: user.organizationId,
        file,
      });

      const now = new Date().toISOString();
      const uploadedFile: SongFile = {
        id: crypto.randomUUID(),
        name: file.name,
        path: filePath,
        size: file.size,
        type: file.type,
        createdAt: now,
        updatedAt: now,
      };

      await updateSong(songId, {
        addFiles: [{ file: uploadedFile }],
      });

      toast.success("Chart uploaded");

      onUploadComplete(uploadedFile);
    } catch (error) {
      console.error("Upload error:", error);
      toast.error("Couldn't upload the chart. Try again.");
    } finally {
      setIsUploading(false);
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    multiple: false,
    disabled: isUploading,
  });

  return (
    <div
      {...getRootProps()}
      className={`rounded-md border border-dashed p-6 text-center transition-colors duration-fast ease-out-quart ${
        isDragActive
          ? "border-honey bg-honey-soft"
          : "border-hairline hover:border-hairline-strong"
      } ${isUploading ? "cursor-not-allowed opacity-40" : "cursor-pointer"}`}
    >
      <input {...getInputProps()} />
      {isUploading ? (
        <div className="flex flex-col items-center gap-2">
          <Loader2
            className="h-4 w-4 animate-spin text-fg-muted"
            strokeWidth={1.75}
          />
          <p className="text-body text-fg-muted">Uploading</p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2">
          <UploadCloudIcon
            className="h-5 w-5 text-fg-dim"
            strokeWidth={1.75}
          />
          <p className="text-body text-fg-muted">
            {isDragActive
              ? "Drop the chart here."
              : "Drop a PDF or photo here, or choose one."}
          </p>
          <Button type="button" size="sm" variant="outline" className="mt-2">
            Choose file
          </Button>
        </div>
      )}
    </div>
  );
}
