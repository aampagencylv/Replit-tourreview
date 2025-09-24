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