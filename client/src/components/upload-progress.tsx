import { useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Upload } from "lucide-react";

interface UploadProgressProps {
  progress: number;
  onProgressUpdate: (progressOrUpdater: number | ((prev: number) => number)) => void;
}

export default function UploadProgress({ progress, onProgressUpdate }: UploadProgressProps) {
  useEffect(() => {
    // Simulate upload progress
    let intervalId: NodeJS.Timeout;
    intervalId = setInterval(() => {
      onProgressUpdate((prev: number) => {
        if (prev >= 100) {
          clearInterval(intervalId);
          return 100;
        }
        return prev + Math.random() * 10;
      });
    }, 200);

    return () => clearInterval(intervalId);
  }, [onProgressUpdate]);

  return (
    <div className="text-center">
      <div className="h-16 w-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-6">
        <Upload className="h-8 w-8 text-primary" />
      </div>
      <h3 className="text-xl font-semibold text-foreground mb-2">
        Uploading your testimonial...
      </h3>
      <div className="max-w-sm mx-auto mb-4">
        <Progress value={Math.min(progress, 100)} className="h-2" />
      </div>
      <p className="text-sm text-muted-foreground">
        {Math.floor(Math.min(progress, 100))}% complete
      </p>
      <p className="text-xs text-muted-foreground mt-2">
        Please don't close this window while uploading
      </p>
    </div>
  );
}
