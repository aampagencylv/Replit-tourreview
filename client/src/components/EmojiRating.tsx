import { Button } from "@/components/ui/button";

interface EmojiRatingProps {
  onExperienceSelect: (experience: "good" | "bad") => void;
  className?: string;
}

export default function EmojiRating({ onExperienceSelect, className = "" }: EmojiRatingProps) {
  return (
    <div className={`flex justify-center space-x-8 ${className}`}>
      <Button 
        onClick={() => onExperienceSelect("bad")}
        className="flex flex-col items-center p-8 bg-white hover:bg-yellow-50 border-2 border-gray-200 hover:border-yellow-300 rounded-2xl transition-all min-w-40 shadow-md hover:shadow-lg"
        data-testid="button-bad-experience"
      >
        <div className="text-6xl mb-4">😐</div>
        <span className="text-gray-800 font-semibold text-lg">Could be better</span>
      </Button>
      
      <Button 
        onClick={() => onExperienceSelect("good")}
        className="flex flex-col items-center p-8 bg-white hover:bg-green-50 border-2 border-gray-200 hover:border-green-300 rounded-2xl transition-all min-w-40 shadow-md hover:shadow-lg"
        data-testid="button-good-experience"
      >
        <div className="text-6xl mb-4">😊</div>
        <span className="text-gray-800 font-semibold text-lg">Good experience!</span>
      </Button>
    </div>
  );
}