import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Code, Copy, Eye, ExternalLink } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface ReviewWidgetGeneratorProps {
  businessId: string;
}

export default function ReviewWidgetGenerator({ businessId }: ReviewWidgetGeneratorProps) {
  const { toast } = useToast();
  const [maxReviews, setMaxReviews] = useState(5);
  const [showPreview, setShowPreview] = useState(false);

  const currentDomain = window.location.origin;
  
  const embedCode = `<!-- Reviews Widget -->
<div id="reviews-widget"></div>
<script src="${currentDomain}/widgets/${businessId}.js"></script>

<!-- Optional: Custom container and options -->
<script>
// You can also create the widget programmatically:
// ReviewsWidget.create('your-container-id', { maxReviews: ${maxReviews} });
</script>`;

  const htmlExampleCode = `<!DOCTYPE html>
<html>
<head>
    <title>Your Website</title>
</head>
<body>
    <h1>Welcome to Our Business</h1>
    
    <!-- Your existing content -->
    
    <!-- Reviews Widget -->
    <div id="reviews-widget"></div>
    <script src="${currentDomain}/widgets/${businessId}.js"></script>
    
</body>
</html>`;

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast({
      title: 'Copied!',
      description: `${label} copied to clipboard.`,
    });
  };

  const openPreview = () => {
    const previewWindow = window.open('', '_blank', 'width=800,height=600');
    if (previewWindow) {
      previewWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Reviews Widget Preview</title>
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <style>
                body { 
                    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                    margin: 0;
                    padding: 20px;
                    background: #f9fafb;
                }
                .preview-header {
                    text-align: center;
                    margin-bottom: 30px;
                    padding: 20px;
                    background: white;
                    border-radius: 8px;
                    box-shadow: 0 1px 3px rgba(0,0,0,0.1);
                }
                .preview-header h1 {
                    margin: 0 0 8px 0;
                    color: #1f2937;
                }
                .preview-header p {
                    margin: 0;
                    color: #6b7280;
                }
            </style>
        </head>
        <body>
            <div class="preview-header">
                <h1>Reviews Widget Preview</h1>
                <p>This is how your widget will appear on your website</p>
            </div>
            <div id="reviews-widget"></div>
            <script src="${currentDomain}/widgets/${businessId}.js"></script>
        </body>
        </html>
      `);
      previewWindow.document.close();
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Code className="h-5 w-5" />
            Review Widget Generator
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Configuration */}
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="max-reviews">Maximum Reviews to Display</Label>
                <Input
                  id="max-reviews"
                  type="number"
                  min="1"
                  max="20"
                  value={maxReviews}
                  onChange={(e) => setMaxReviews(parseInt(e.target.value) || 5)}
                  data-testid="input-max-reviews"
                />
              </div>
              <div className="flex items-end">
                <Button
                  onClick={openPreview}
                  variant="outline"
                  className="w-full"
                  data-testid="button-preview-widget"
                >
                  <Eye className="h-4 w-4 mr-2" />
                  Preview Widget
                </Button>
              </div>
            </div>
          </div>

          {/* Widget Status */}
          <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-medium text-blue-900">Widget Status</h4>
                <p className="text-sm text-blue-700 mt-1">
                  Only approved and published reviews will be displayed in your widget
                </p>
              </div>
              <Badge className="bg-blue-100 text-blue-800">
                <ExternalLink className="h-3 w-3 mr-1" />
                Live
              </Badge>
            </div>
          </div>

          {/* Embed Code */}
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <Label>Simple Embed Code</Label>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => copyToClipboard(embedCode, 'Embed code')}
                  data-testid="button-copy-embed"
                >
                  <Copy className="h-4 w-4 mr-1" />
                  Copy
                </Button>
              </div>
              <div className="relative">
                <pre className="bg-gray-900 text-gray-100 p-4 rounded-lg text-sm overflow-x-auto">
                  <code>{embedCode}</code>
                </pre>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <Label>Complete HTML Example</Label>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => copyToClipboard(htmlExampleCode, 'HTML example')}
                  data-testid="button-copy-html"
                >
                  <Copy className="h-4 w-4 mr-1" />
                  Copy
                </Button>
              </div>
              <div className="relative">
                <pre className="bg-gray-900 text-gray-100 p-4 rounded-lg text-sm overflow-x-auto max-h-64">
                  <code>{htmlExampleCode}</code>
                </pre>
              </div>
            </div>
          </div>

          {/* Instructions */}
          <div className="space-y-4">
            <h4 className="font-medium text-gray-900 dark:text-white">Installation Instructions</h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card className="p-4">
                <div className="text-center">
                  <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-2">
                    <span className="text-blue-600 font-semibold">1</span>
                  </div>
                  <h5 className="font-medium mb-1">Copy the Code</h5>
                  <p className="text-sm text-gray-600">Copy the embed code above</p>
                </div>
              </Card>
              
              <Card className="p-4">
                <div className="text-center">
                  <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-2">
                    <span className="text-blue-600 font-semibold">2</span>
                  </div>
                  <h5 className="font-medium mb-1">Paste on Website</h5>
                  <p className="text-sm text-gray-600">Add it to your HTML where you want reviews</p>
                </div>
              </Card>
              
              <Card className="p-4">
                <div className="text-center">
                  <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-2">
                    <span className="text-blue-600 font-semibold">3</span>
                  </div>
                  <h5 className="font-medium mb-1">That's It!</h5>
                  <p className="text-sm text-gray-600">Your reviews will appear automatically</p>
                </div>
              </Card>
            </div>
          </div>

          {/* Features */}
          <div className="p-4 bg-green-50 rounded-lg border border-green-200">
            <h4 className="font-medium text-green-900 mb-2">Widget Features</h4>
            <ul className="text-sm text-green-700 space-y-1">
              <li>• Responsive design works on all devices</li>
              <li>• Automatically updates when you approve/publish new reviews</li>
              <li>• Shows star ratings, reviewer names, and review text</li>
              <li>• Links back to original review sources</li>
              <li>• Fast loading with CDN-style caching</li>
              <li>• No impact on your website's performance</li>
            </ul>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}