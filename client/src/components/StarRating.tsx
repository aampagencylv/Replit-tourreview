import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";

interface StarRatingProps {
  onRatingSelect: (rating: number) => void;
  className?: string;
}

export default function StarRating({ onRatingSelect, className = "" }: StarRatingProps) {
  return (
    <div className={`flex justify-center space-x-2 ${className}`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Button
          key={star}
          variant="ghost"
          size="lg"
          className="p-2 hover:bg-transparent"
          onClick={() => onRatingSelect(star)}
          data-testid={`star-${star}`}
        >
          <Star className="h-12 w-12 text-yellow-400 hover:text-yellow-500 transition-colors fill-current" />
        </Button>
      ))}
    </div>
  );
}