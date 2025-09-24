import { Resend } from 'resend';

if (!process.env.RESEND_API_KEY) {
  console.warn("RESEND_API_KEY environment variable not set - email notifications will be disabled");
}

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

interface EmailParams {
  to: string;
  from: string;
  subject: string;
  text?: string;
  html?: string;
}

export async function sendEmail(params: EmailParams): Promise<boolean> {
  if (!resend) {
    console.log('Email would be sent to:', params.to, 'Subject:', params.subject);
    return true; // Return true for development without API key
  }

  try {
    const emailOptions: any = {
      from: params.from,
      to: params.to,
      subject: params.subject,
    };
    
    if (params.html) {
      emailOptions.html = params.html;
    }
    if (params.text) {
      emailOptions.text = params.text;
    }
    
    await resend.emails.send(emailOptions);
    return true;
  } catch (error) {
    console.error('Resend email error:', error);
    return false;
  }
}

export async function sendTestimonialNotification(
  businessEmail: string,
  campaignName: string,
  customerName: string,
  testimonialId: string
): Promise<boolean> {
  const subject = `New testimonial received for ${campaignName}`;
  const html = `
    <h2>New Video Testimonial Received!</h2>
    <p>You've received a new video testimonial from <strong>${customerName}</strong> for your campaign "<strong>${campaignName}</strong>".</p>
    <p>You can view and manage your testimonials in your dashboard.</p>
    <p>Testimonial ID: ${testimonialId}</p>
    <hr>
    <p><em>This is an automated message from TestiMonial Pro.</em></p>
  `;

  return sendEmail({
    to: businessEmail,
    from: process.env.RESEND_FROM_EMAIL || 'noreply@testimonial-pro.com',
    subject,
    html,
    text: `New video testimonial received from ${customerName} for ${campaignName}. Testimonial ID: ${testimonialId}`
  });
}

export async function sendTestimonialRequest(
  customerEmail: string,
  customerName: string,
  businessName: string,
  campaignName: string,
  testimonialLink: string,
  customMessage?: string
): Promise<boolean> {
  const subject = `Share your experience with ${businessName}`;
  
  const defaultMessage = `Hi ${customerName},

We hope you had a great experience with ${businessName}! We'd love to hear about it.

Could you take just 2 minutes to share your experience? Your feedback helps other customers discover us and helps us improve our service.`;

  const finalMessage = customMessage || defaultMessage;
  
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <h2 style="color: #333; text-align: center;">Share Your Experience</h2>
      
      <div style="background: #f8f9fa; padding: 20px; border-radius: 10px; margin: 20px 0;">
        <p style="color: #555; line-height: 1.6; margin: 0;">${finalMessage.replace(/\n/g, '<br>')}</p>
      </div>
      
      <div style="text-align: center; margin: 30px 0;">
        <a href="${testimonialLink}" 
           style="background: #007bff; color: white; padding: 15px 30px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">
          Share Your Experience
        </a>
      </div>
      
      <p style="color: #666; font-size: 14px; text-align: center; margin-top: 30px;">
        This should only take 2-3 minutes of your time.<br>
        Thank you for helping us improve!
      </p>
      
      <hr style="margin: 30px 0; border: none; border-top: 1px solid #eee;">
      <p style="color: #999; font-size: 12px; text-align: center;">
        <em>This message was sent by ${businessName}. If you don't want to receive these emails, please contact them directly.</em>
      </p>
    </div>
  `;

  const text = `${finalMessage}

Share your experience here: ${testimonialLink}

This should only take 2-3 minutes of your time.
Thank you for helping us improve!`;

  return sendEmail({
    to: customerEmail,
    from: process.env.RESEND_FROM_EMAIL || 'noreply@testimonial-pro.com',
    subject,
    html,
    text
  });
}