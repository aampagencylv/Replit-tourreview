import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Video, Square, Play, Pause } from "lucide-react";

interface VideoRecorderProps {
  onVideoRecorded: (blob: Blob) => void;
  onCancel: () => void;
}

export default function VideoRecorder({ onVideoRecorded, onCancel }: VideoRecorderProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    startCamera();
    return () => {
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  const startCamera = async () => {
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      setStream(mediaStream);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }
    } catch (error) {
      console.error('Error accessing camera:', error);
    }
  };

  const startRecording = () => {
    if (!stream) return;

    chunksRef.current = [];
    const mediaRecorder = new MediaRecorder(stream);
    mediaRecorderRef.current = mediaRecorder;

    mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    mediaRecorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: 'video/webm' });
      setRecordedBlob(blob);
      
      // Show recorded video
      if (videoRef.current) {
        videoRef.current.srcObject = null;
        videoRef.current.src = URL.createObjectURL(blob);
        videoRef.current.controls = true;
      }
    };

    mediaRecorder.start();
    setIsRecording(true);
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    
    // Stop camera stream
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
    }
  };

  const handleUseRecording = () => {
    if (recordedBlob) {
      onVideoRecorded(recordedBlob);
    }
  };

  const handleRetake = () => {
    setRecordedBlob(null);
    startCamera();
    if (videoRef.current) {
      videoRef.current.controls = false;
    }
  };

  return (
    <div className="text-center">
      <div className="aspect-video bg-gray-900 rounded-lg mb-6 relative overflow-hidden">
        <video 
          ref={videoRef} 
          autoPlay 
          muted={isRecording}
          className="w-full h-full object-cover"
          data-testid="video-recorder"
        />
        
        {isRecording && (
          <div className="absolute top-4 left-4 flex items-center space-x-2">
            <div className="h-3 w-3 bg-red-500 rounded-full animate-pulse"></div>
            <span className="text-white text-sm font-medium">Recording</span>
          </div>
        )}
      </div>
      
      {!recordedBlob ? (
        <div className="flex justify-center space-x-4">
          {!isRecording ? (
            <>
              <Button onClick={onCancel} variant="outline" data-testid="button-cancel-recording">
                Cancel
              </Button>
              <Button 
                onClick={startRecording}
                className="bg-red-500 hover:bg-red-600 text-white"
                data-testid="button-start-recording"
              >
                <Video className="h-4 w-4 mr-2" />
                Start Recording
              </Button>
            </>
          ) : (
            <Button 
              onClick={stopRecording}
              className="bg-red-500 hover:bg-red-600 text-white"
              data-testid="button-stop-recording"
            >
              <Square className="h-4 w-4 mr-2" />
              Stop Recording
            </Button>
          )}
        </div>
      ) : (
        <div className="flex justify-center space-x-4">
          <Button 
            onClick={handleRetake} 
            variant="outline"
            data-testid="button-retake"
          >
            Retake
          </Button>
          <Button 
            onClick={handleUseRecording}
            data-testid="button-use-recording"
          >
            Use This Recording
          </Button>
        </div>
      )}
    </div>
  );
}
