import { MailService } from '@sendgrid/mail';

if (!process.env.SENDGRID_API_KEY) {
  console.warn("SENDGRID_API_KEY environment variable not set - email notifications will be disabled");
}

const mailService = new MailService();
if (process.env.SENDGRID_API_KEY) {
  mailService.setApiKey(process.env.SENDGRID_API_KEY);
}

interface EmailParams {
  to: string;
  from: string;
  subject: string;
  text?: string;
  html?: string;
}

export async function sendEmail(params: EmailParams): Promise<boolean> {
  if (!process.env.SENDGRID_API_KEY) {
    console.log('Email would be sent to:', params.to, 'Subject:', params.subject);
    return true; // Return true for development without API key
  }

  try {
    const emailData: any = {
      to: params.to,
      from: params.from,
      subject: params.subject,
      html: params.html,
    };
    
    if (params.text) {
      emailData.text = params.text;
    }
    
    await mailService.send(emailData);
    return true;
  } catch (error) {
    console.error('SendGrid email error:', error);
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
    from: (process.env.SENDGRID_FROM_EMAIL as string) || 'noreply@testimonial-pro.com',
    subject,
    html,
    text: `New video testimonial received from ${customerName} for ${campaignName}. Testimonial ID: ${testimonialId}`
  });
}
