CREATE TYPE "public"."report_breakdown" AS ENUM('parent_category', 'category', 'third_party', 'payment_method', 'account');--> statement-breakpoint
CREATE TYPE "public"."report_display" AS ENUM('periodic', 'cumulative', 'breakdown', 'total');--> statement-breakpoint
CREATE TYPE "public"."report_measure" AS ENUM('expense', 'income', 'net');--> statement-breakpoint
CREATE TYPE "public"."report_period" AS ENUM('month', 'quarter', 'year');--> statement-breakpoint
CREATE TYPE "public"."report_range" AS ENUM('last_3_months', 'last_12_months', 'current_year', 'previous_year', 'all_time', 'custom');--> statement-breakpoint
CREATE TABLE "report" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"member_id" uuid NOT NULL,
	"title" varchar(64) NOT NULL,
	"measure" "report_measure" NOT NULL,
	"display" "report_display" NOT NULL,
	"period" "report_period",
	"breakdown_by" "report_breakdown",
	"breakdown_limit" integer,
	"range" "report_range" NOT NULL,
	"date_from" date,
	"date_to" date,
	"third_party" varchar(255),
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"homepage" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_period_required" CHECK (("report"."display" in ('periodic', 'cumulative')) = ("report"."period" is not null)),
	CONSTRAINT "report_breakdown_required" CHECK (("report"."display" = 'breakdown') = ("report"."breakdown_by" is not null and "report"."breakdown_limit" is not null and "report"."breakdown_limit" between 1 and 50)),
	CONSTRAINT "report_breakdown_measure" CHECK ("report"."display" <> 'breakdown' or "report"."measure" <> 'net'),
	CONSTRAINT "report_custom_range" CHECK ("report"."range" <> 'custom' or "report"."date_from" is not null),
	CONSTRAINT "report_date_order" CHECK ("report"."date_to" is null or "report"."date_from" is null or "report"."date_to" >= "report"."date_from")
);
--> statement-breakpoint
CREATE TABLE "report_account" (
	"report_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	CONSTRAINT "report_account_report_id_account_id_pk" PRIMARY KEY("report_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "report_category" (
	"report_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	CONSTRAINT "report_category_report_id_category_id_pk" PRIMARY KEY("report_id","category_id")
);
--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "report_member_id_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_account" ADD CONSTRAINT "report_account_report_id_report_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."report"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_account" ADD CONSTRAINT "report_account_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_category" ADD CONSTRAINT "report_category_report_id_report_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."report"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_category" ADD CONSTRAINT "report_category_category_id_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."category"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "report_member_id_idx" ON "report" USING btree ("member_id");