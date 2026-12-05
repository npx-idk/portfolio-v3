ALTER TABLE "chat_message" ADD COLUMN "message_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_message" ADD CONSTRAINT "chat_message_thread_message" UNIQUE("thread_id","message_id");