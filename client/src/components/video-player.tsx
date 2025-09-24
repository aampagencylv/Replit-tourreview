import { useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { X, Download, Share } from "lucide-react";
import type { Testimonial } from "@shared/schema";

interface VideoPlayerProps {
  testimonial: Testimonial;
  onClose: () => void;
}

export default function VideoPlayer({ testimonial, onClose }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    // Prevent body scroll when modal is open
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, []);

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = testimonial.videoUrl;
    link.download = `testimonial-${testimonial.customerName.replace(/\s+/g, '-')}.webm`;
    link.click();
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Testimonial from ${testimonial.customerName}`,
          text: `Check out this testimonial from ${testimonial.customerName}`,
          url: window.location.href,
        });
      } catch (error) {
        console.log('Error sharing:', error);
      }
    } else {
      // Fallback: copy link to clipboard
      navigator.clipboard.writeText(window.location.href);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm">
      <div className="fixed inset-0 overflow-y-auto">
        <div className="flex min-h-full items-center justify-center p-4">
          <Card className="w-full max-w-2xl">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Customer Testimonial</CardTitle>
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={onClose}
                  data-testid="button-close-video"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            
            <CardContent>
              <div className="aspect-video bg-black rounded-lg mb-4 overflow-hidden">
                <video 
                  ref={videoRef}
                  src={testimonial.videoUrl}
                  controls
                  className="w-full h-full"
                  data-testid="video-player"
                />
              </div>
              
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium text-foreground">{testimonial.customerName}</p>
                  <p className="text-sm text-muted-foreground">
                    {testimonial.duration && `Duration: ${Math.floor(testimonial.duration / 60)}:${(testimonial.duration % 60).toString().padStart(2, '0')}`}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Submitted {new Date(testimonial.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex space-x-2">
                  <Button 
                    onClick={handleDownload}
                    data-testid="button-download-testimonial"
                  >
                    <Download className="h-4 w-4 mr-2" />
                    Download
                  </Button>
                  <Button 
                    variant="secondary"
                    onClick={handleShare}
                    data-testid="button-share-testimonial"
                  >
                    <Share className="h-4 w-4 mr-2" />
                    Share
                  </Button>
                </div>
              </div>

              {testimonial.transcript && (
                <div className="mt-4 p-4 bg-muted rounded-lg">
                  <h4 className="font-medium text-foreground mb-2">Transcript</h4>
                  <p className="text-sm text-muted-foreground">{testimonial.transcript}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
