/** Starter types that mirror supabase/schema.sql. Regenerate after schema changes. */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type AccountRole = "admin" | "office_manager" | "data_entry" | "follower";
export type CorrespondenceDirection = "incoming" | "outgoing";
export type CorrespondenceStatus = "registered" | "in_progress" | "awaiting_reply" | "completed" | "archived";
export type MailCaseStatus = "pending" | "approved" | "rejected" | "in_progress" | "completed";

type ProfileRow = {
  id: string;
  full_name: string;
  username: string | null;
  phone: string | null;
  role: AccountRole;
  office_name: string | null;
  profile_image_path?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

type CorrespondenceRow = {
  id: string;
  reference_number: string;
  direction: CorrespondenceDirection;
  subject: string;
  source_name: string | null;
  destination_name: string | null;
  status: CorrespondenceStatus;
  confidentiality: "normal" | "confidential" | "secret";
  document_date: string | null;
  received_at: string | null;
  due_at: string | null;
  notes: string | null;
  created_by: string | null;
  assigned_to: string | null;
  created_at: string;
  updated_at: string;
};

type CorrespondenceEventRow = {
  id: string;
  correspondence_id: string;
  actor_id: string | null;
  event_type: string;
  note: string | null;
  details: Json;
  created_at: string;
};

type MailCaseRow = {
  id: string;
  case_number: string;
  case_type: "incoming_outgoing";
  status: MailCaseStatus;
  requester_name: string;
  requester_phone: string;
  request_details: string;
  incoming_number: string;
  incoming_date: string;
  outgoing_number: string;
  outgoing_date: string;
  attachment_path: string;
  attachment_name: string;
  attachment_mime_type: string;
  attachment_size: number;
  outgoing_attachment_path: string;
  outgoing_attachment_name: string;
  outgoing_attachment_mime_type: string;
  outgoing_attachment_size: number;
  request_attachments: Json;
  incoming_books: Json;
  outgoing_books: Json;
  created_by: string;
  created_at: string;
};

type MailCaseAttachmentRow = {
  id: string;
  case_id: string;
  category: "request" | "incoming" | "outgoing";
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_by: string;
  created_at: string;
};

export type Database = {
  public: {
    Tables: {
      users: {
        Row: ProfileRow & { username: string };
        Insert: Omit<ProfileRow, "created_at" | "updated_at"> & { username: string; created_at?: string; updated_at?: string };
        Update: Partial<Omit<ProfileRow, "id">> & { username?: string };
        Relationships: [];
      };
      profiles: {
        Row: ProfileRow;
        Insert: Omit<ProfileRow, "created_at" | "updated_at"> & { created_at?: string; updated_at?: string };
        Update: Partial<Omit<ProfileRow, "id">>;
        Relationships: [];
      };
      correspondence: {
        Row: CorrespondenceRow;
        Insert: Omit<CorrespondenceRow, "id" | "created_at" | "updated_at"> & { id?: string; created_at?: string; updated_at?: string };
        Update: Partial<Omit<CorrespondenceRow, "id">>;
        Relationships: [];
      };
      correspondence_events: {
        Row: CorrespondenceEventRow;
        Insert: Omit<CorrespondenceEventRow, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<Omit<CorrespondenceEventRow, "id">>;
        Relationships: [];
      };
      mail_cases: {
        Row: MailCaseRow;
        Insert: Omit<MailCaseRow, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<Omit<MailCaseRow, "id">>;
        Relationships: [];
      };
      mail_case_attachments: {
        Row: MailCaseAttachmentRow;
        Insert: Omit<MailCaseAttachmentRow, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<Omit<MailCaseAttachmentRow, "id" | "case_id">>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: {
      correspondence_direction: CorrespondenceDirection;
      correspondence_status: CorrespondenceStatus;
    };
    CompositeTypes: Record<string, never>;
  };
};
