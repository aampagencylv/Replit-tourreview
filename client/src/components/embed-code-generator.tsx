import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { X, Copy, Check } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface EmbedCodeGeneratorProps {
  businessId: string;
  onClose: () => void;
}

export default function EmbedCodeGenerator({ businessId, onClose }: EmbedCodeGeneratorProps) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const { data: embedData } = useQuery<{ embedCode: string; testimonialCount: number }>({
    queryKey: ['/api/embed', businessId],
  });

  const handleCopy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      toast({
        title: "Copied!",
        description: "Embed code copied to clipboard.",
      });
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to copy to clipboard",
        variant: "destructive",
      });
    }
  };

  const basicEmbedCode = `<div id="testimonial-widget" data-business="${businessId}"></div>
<script>
(function() {
  const widget = document.getElementById('testimonial-widget');
  fetch('/api/businesses/${businessId}/testimonials')
    .then(response => response.json())
    .then(testimonials => {
      widget.innerHTML = testimonials.map(t => 
        \`<div class="testimonial">
          <video src="\${t.videoUrl}" controls style="width: 100%; max-width: 400px;"></video>
          <p><strong>\${t.customerName}</strong></p>
        </div>\`
      ).join('');
    });
})();
</script>`;

  const carouselEmbedCode = `<div id="testimonial-carousel" data-business="${businessId}" style="max-width: 600px; overflow: hidden;"></div>
<script>
(function() {
  const carousel = document.getElementById('testimonial-carousel');
  fetch('/api/businesses/${businessId}/testimonials')
    .then(response => response.json())
    .then(testimonials => {
      let currentIndex = 0;
      const showTestimonial = () => {
        if (testimonials.length === 0) return;
        const t = testimonials[currentIndex];
        carousel.innerHTML = \`
          <div style="text-align: center; padding: 20px; border: 1px solid #ddd; border-radius: 8px;">
            <video src="\${t.videoUrl}" controls style="width: 100%; max-width: 400px; margin-bottom: 10px;"></video>
            <p style="font-weight: bold; margin: 0;">\${t.customerName}</p>
            <div style="margin-top: 10px;">
              <button onclick="prevTestimonial()" style="margin-right: 10px;">Previous</button>
              <button onclick="nextTestimonial()">Next</button>
            </div>
          </div>\`;
      };
      
      window.nextTestimonial = () => {
        currentIndex = (currentIndex + 1) % testimonials.length;
        showTestimonial();
      };
      
      window.prevTestimonial = () => {
        currentIndex = (currentIndex - 1 + testimonials.length) % testimonials.length;
        showTestimonial();
      };
      
      showTestimonial();
    });
})();
</script>`;

  const gridEmbedCode = `<div id="testimonial-grid" data-business="${businessId}" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 20px;"></div>
<script>
(function() {
  const grid = document.getElementById('testimonial-grid');
  fetch('/api/businesses/${businessId}/testimonials')
    .then(response => response.json())
    .then(testimonials => {
      grid.innerHTML = testimonials.map(t => 
        \`<div style="border: 1px solid #ddd; border-radius: 8px; padding: 15px; text-align: center;">
          <video src="\${t.videoUrl}" controls style="width: 100%; margin-bottom: 10px;"></video>
          <p style="font-weight: bold; margin: 5px 0;">\${t.customerName}</p>
          <p style="font-size: 12px; color: #666; margin: 0;">
            \${new Date(t.createdAt).toLocaleDateString()}
          </p>
        </div>\`
      ).join('');
    });
})();
</script>`;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm">
      <div className="fixed inset-0 overflow-y-auto">
        <div className="flex min-h-full items-center justify-center p-4">
          <Card className="w-full max-w-3xl max-h-[90vh] overflow-y-auto">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Embed Code Generator</CardTitle>
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={onClose}
                  data-testid="button-close-embed"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            
            <CardContent>
              <div className="mb-4">
                <p className="text-sm text-muted-foreground mb-2">
                  {embedData?.testimonialCount || 0} testimonials available for embedding
                </p>
              </div>

              <Tabs defaultValue="basic" className="w-full">
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="basic">Basic List</TabsTrigger>
                  <TabsTrigger value="carousel">Carousel</TabsTrigger>
                  <TabsTrigger value="grid">Grid Layout</TabsTrigger>
                </TabsList>
                
                <TabsContent value="basic" className="space-y-4">
                  <div>
                    <h4 className="font-medium mb-2">Basic List Embed</h4>
                    <p className="text-sm text-muted-foreground mb-3">
                      Simple list of video testimonials
                    </p>
                    <Textarea
                      value={basicEmbedCode}
                      readOnly
                      className="font-mono text-xs"
                      rows={10}
                      data-testid="textarea-basic-embed"
                    />
                    <Button 
                      onClick={() => handleCopy(basicEmbedCode)}
                      className="mt-2"
                      data-testid="button-copy-basic"
                    >
                      {copied ? <Check className="h-4 w-4 mr-2" /> : <Copy className="h-4 w-4 mr-2" />}
                      {copied ? "Copied!" : "Copy Code"}
                    </Button>
                  </div>
                </TabsContent>
                
                <TabsContent value="carousel" className="space-y-4">
                  <div>
                    <h4 className="font-medium mb-2">Carousel Embed</h4>
                    <p className="text-sm text-muted-foreground mb-3">
                      Interactive carousel with navigation buttons
                    </p>
                    <Textarea
                      value={carouselEmbedCode}
                      readOnly
                      className="font-mono text-xs"
                      rows={12}
                      data-testid="textarea-carousel-embed"
                    />
                    <Button 
                      onClick={() => handleCopy(carouselEmbedCode)}
                      className="mt-2"
                      data-testid="button-copy-carousel"
                    >
                      {copied ? <Check className="h-4 w-4 mr-2" /> : <Copy className="h-4 w-4 mr-2" />}
                      {copied ? "Copied!" : "Copy Code"}
                    </Button>
                  </div>
                </TabsContent>
                
                <TabsContent value="grid" className="space-y-4">
                  <div>
                    <h4 className="font-medium mb-2">Grid Layout Embed</h4>
                    <p className="text-sm text-muted-foreground mb-3">
                      Responsive grid layout for multiple testimonials
                    </p>
                    <Textarea
                      value={gridEmbedCode}
                      readOnly
                      className="font-mono text-xs"
                      rows={10}
                      data-testid="textarea-grid-embed"
                    />
                    <Button 
                      onClick={() => handleCopy(gridEmbedCode)}
                      className="mt-2"
                      data-testid="button-copy-grid"
                    >
                      {copied ? <Check className="h-4 w-4 mr-2" /> : <Copy className="h-4 w-4 mr-2" />}
                      {copied ? "Copied!" : "Copy Code"}
                    </Button>
                  </div>
                </TabsContent>
              </Tabs>

              <div className="mt-6 p-4 bg-muted rounded-lg">
                <h4 className="font-medium mb-2">Installation Instructions</h4>
                <ol className="text-sm text-muted-foreground space-y-1">
                  <li>1. Copy the embed code above</li>
                  <li>2. Paste it into your website's HTML where you want the testimonials to appear</li>
                  <li>3. The testimonials will load automatically when the page loads</li>
                  <li>4. The widget will update automatically as new testimonials are added</li>
                </ol>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
