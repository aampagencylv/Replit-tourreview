import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Video, Square, Play, Pause, RotateCcw } from "lucide-react";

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
    <div className="w-full max-w-md mx-auto px-4">
      {/* Mobile-optimized video preview */}
      <div className="aspect-[9/16] sm:aspect-video bg-gray-900 rounded-2xl mb-6 relative overflow-hidden shadow-2xl">
        <video 
          ref={videoRef} 
          autoPlay 
          muted={isRecording}
          className="w-full h-full object-cover"
          data-testid="video-recorder"
        />
        
        {isRecording && (
          <div className="absolute top-4 left-4 flex items-center space-x-2 bg-black bg-opacity-50 px-3 py-1 rounded-full">
            <div className="h-3 w-3 bg-red-500 rounded-full animate-pulse"></div>
            <span className="text-white text-sm font-medium">Recording</span>
          </div>
        )}
        
        {/* Mobile-friendly overlay guidance */}
        {!isRecording && !recordedBlob && (
          <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-20">
            <div className="text-center text-white">
              <Video className="h-12 w-12 mx-auto mb-2 opacity-80" />
              <p className="text-sm font-medium">Position yourself well</p>
              <p className="text-xs opacity-80">Look at the camera and speak clearly</p>
            </div>
          </div>
        )}
      </div>
      
      {/* Mobile-optimized controls */}
      {!recordedBlob ? (
        <div className="space-y-4">
          {!isRecording ? (
            <>
              {/* Large mobile-friendly record button */}
              <Button 
                onClick={startRecording}
                className="w-full h-16 bg-red-500 hover:bg-red-600 text-white text-lg font-semibold rounded-2xl shadow-lg"
                data-testid="button-start-recording"
              >
                <Video className="h-6 w-6 mr-3" />
                Start Recording
              </Button>
              
              <Button 
                onClick={onCancel} 
                variant="ghost" 
                className="w-full h-12 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl"
                data-testid="button-cancel-recording"
              >
                Go Back
              </Button>
            </>
          ) : (
            <Button 
              onClick={stopRecording}
              className="w-full h-16 bg-red-500 hover:bg-red-600 text-white text-lg font-semibold rounded-2xl shadow-lg animate-pulse"
              data-testid="button-stop-recording"
            >
              <Square className="h-6 w-6 mr-3" />
              Tap to Stop
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Preview controls */}
          <div className="text-center mb-4">
            <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-200 mb-1">How does it look?</h3>
            <p className="text-sm text-gray-600 dark:text-gray-400">Play your video to review it</p>
          </div>
          
          <Button 
            onClick={handleUseRecording}
            className="w-full h-16 bg-blue-600 hover:bg-blue-700 text-white text-lg font-semibold rounded-2xl shadow-lg"
            data-testid="button-use-recording"
          >
            Looks Great! Continue
          </Button>
          
          <Button 
            onClick={handleRetake} 
            variant="outline"
            className="w-full h-12 border-2 border-gray-200 hover:border-gray-300 text-gray-700 dark:text-gray-300 rounded-xl"
            data-testid="button-retake"
          >
            <RotateCcw className="h-4 w-4 mr-2" />
            Record Again
          </Button>
        </div>
      )}
    </div>
  );
}
