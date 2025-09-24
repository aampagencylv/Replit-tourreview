# Video Testimonial Platform

## Overview

This is a full-stack video testimonial collection platform built with a modern tech stack. The application allows businesses to create testimonial campaigns, collect video testimonials from customers, and manage their testimonial content. The platform features a React frontend with shadcn/ui components, an Express.js backend, and PostgreSQL database with Drizzle ORM.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React with TypeScript using Vite as the build tool
- **UI Library**: shadcn/ui components with Radix UI primitives for accessibility
- **Styling**: Tailwind CSS with CSS variables for theming support
- **State Management**: TanStack Query (React Query) for server state management
- **Routing**: Wouter for client-side routing
- **Forms**: React Hook Form with Zod validation through @hookform/resolvers

### Backend Architecture
- **Framework**: Express.js with TypeScript
- **Database ORM**: Drizzle ORM with PostgreSQL
- **File Upload**: Multer for handling video file uploads with local storage
- **Email Services**: Dual email provider support (SendGrid and Resend) for notifications
- **Session Management**: Express sessions with PostgreSQL store
- **API Structure**: RESTful API with structured error handling and request logging

### Database Design
- **Primary Database**: PostgreSQL with Neon serverless driver
- **Schema Management**: Drizzle ORM with migrations in `/migrations` directory
- **Core Entities**:
  - Businesses: Core account entities with email and webhook configuration
  - Campaigns: Testimonial collection campaigns with questions and settings
  - Testimonials: Video testimonial records with metadata and file references
  - Thank You Videos: Custom videos businesses can upload for customer responses

### File Storage Strategy
- **Video Storage**: Local filesystem storage in `/uploads` directory
- **File Handling**: Multer middleware with file type validation (video files only)
- **File Size Limits**: 100MB maximum file size for video uploads
- **Static Serving**: Express static middleware serves uploaded files

### Development Environment
- **Build System**: Vite for frontend bundling with React and TypeScript support
- **Development Server**: Integrated Vite dev server with Express backend
- **Hot Module Replacement**: Enabled in development with error overlay
- **Type Safety**: Shared TypeScript types between frontend and backend via `/shared` directory

## External Dependencies

### Database and Infrastructure
- **Neon Database**: Serverless PostgreSQL hosting with connection pooling
- **Environment Variables**: DATABASE_URL for database connection

### Email Services
- **SendGrid**: Primary email service for testimonial notifications (SENDGRID_API_KEY)
- **Resend**: Alternative email service option (RESEND_API_KEY)
- **Graceful Degradation**: Email services work without API keys in development

### UI and Component Libraries
- **Radix UI**: Comprehensive primitive components for accessibility
- **Lucide React**: Icon library for consistent iconography
- **Tailwind CSS**: Utility-first CSS framework with custom design system
- **shadcn/ui**: Pre-built component library built on Radix UI

### Development Tools
- **Replit Integration**: Cartographer and dev banner plugins for Replit environment
- **TypeScript**: Full type safety across frontend, backend, and shared code
- **ESBuild**: Fast bundling for production builds
- **PostCSS**: CSS processing with Tailwind and Autoprefixer