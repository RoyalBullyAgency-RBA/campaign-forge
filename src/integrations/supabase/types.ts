export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      activity_logs: {
        Row: {
          action: string
          actor_user_id: string
          campaign_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          metadata: NonNullable<Json>
          subject_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id: string
          campaign_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          metadata?: NonNullable<Json>
          subject_user_id?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string
          campaign_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          metadata?: NonNullable<Json>
          subject_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_logs_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_logs_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_logs_subject_user_id_fkey"
            columns: ["subject_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_chat_attachments: {
        Row: {
          conversation_id: string
          created_at: string
          extracted_text: string | null
          extraction_error: string | null
          extraction_status: string
          file_name: string
          file_path: string
          id: string
          mime_type: string | null
          size_bytes: number
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          extracted_text?: string | null
          extraction_error?: string | null
          extraction_status?: string
          file_name: string
          file_path: string
          id?: string
          mime_type?: string | null
          size_bytes?: number
          uploaded_by: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          extracted_text?: string | null
          extraction_error?: string | null
          extraction_status?: string
          file_name?: string
          file_path?: string
          id?: string
          mime_type?: string | null
          size_bytes?: number
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_chat_attachments_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_chat_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_chat_attachments_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_chat_conversations: {
        Row: {
          created_at: string
          id: string
          selected_avatar_id: string | null
          selected_brand_kit_id: string | null
          selected_product_id: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          selected_avatar_id?: string | null
          selected_brand_kit_id?: string | null
          selected_product_id?: string | null
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          selected_avatar_id?: string | null
          selected_brand_kit_id?: string | null
          selected_product_id?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_chat_conversations_selected_avatar_id_fkey"
            columns: ["selected_avatar_id"]
            isOneToOne: false
            referencedRelation: "avatars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_chat_conversations_selected_brand_kit_id_fkey"
            columns: ["selected_brand_kit_id"]
            isOneToOne: false
            referencedRelation: "brand_kits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_chat_conversations_selected_product_id_fkey"
            columns: ["selected_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_chat_conversations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_chat_message_images: {
        Row: {
          created_at: string
          error_message: string | null
          file_path: string | null
          height: number | null
          id: string
          message_id: string
          mime_type: string | null
          prompt: string
          status: string
          updated_at: string
          variation_index: number
          width: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          file_path?: string | null
          height?: number | null
          id?: string
          message_id: string
          mime_type?: string | null
          prompt: string
          status?: string
          updated_at?: string
          variation_index: number
          width?: number | null
        }
        Update: {
          created_at?: string
          error_message?: string | null
          file_path?: string | null
          height?: number | null
          id?: string
          message_id?: string
          mime_type?: string | null
          prompt?: string
          status?: string
          updated_at?: string
          variation_index?: number
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_chat_message_images_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "ai_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_chat_messages: {
        Row: {
          asset_type: string | null
          client_request_id: string | null
          content: string
          conversation_id: string
          created_at: string
          error_message: string | null
          generation_status: string
          id: string
          message_kind: string
          role: string
          structured_content: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          asset_type?: string | null
          client_request_id?: string | null
          content?: string
          conversation_id: string
          created_at?: string
          error_message?: string | null
          generation_status?: string
          id?: string
          message_kind?: string
          role: string
          structured_content?: Json | null
          updated_at?: string
        }
        Update: {
          asset_type?: string | null
          client_request_id?: string | null
          content?: string
          conversation_id?: string
          created_at?: string
          error_message?: string | null
          generation_status?: string
          id?: string
          message_kind?: string
          role?: string
          structured_content?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_chat_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_prompts: {
        Row: {
          category: string
          id: string
          is_active: boolean
          prompt_key: string
          system_prompt: string | null
          title: string
          updated_at: string
          updated_by: string | null
          user_prompt: string
        }
        ComputedFields: never
        Insert: {
          category: string
          id?: string
          is_active?: boolean
          prompt_key: string
          system_prompt?: string | null
          title: string
          updated_at?: string
          updated_by?: string | null
          user_prompt: string
        }
        Update: {
          category?: string
          id?: string
          is_active?: boolean
          prompt_key?: string
          system_prompt?: string | null
          title?: string
          updated_at?: string
          updated_by?: string | null
          user_prompt?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_prompts_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          id: string
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id?: string
          key: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Update: {
          id?: string
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      asset_shares: {
        Row: {
          created_at: string
          id: string
          resource_id: string
          resource_type: string
          shared_by: string
          shared_with: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          resource_id: string
          resource_type: string
          shared_by: string
          shared_with: string
        }
        Update: {
          created_at?: string
          id?: string
          resource_id?: string
          resource_type?: string
          shared_by?: string
          shared_with?: string
        }
        Relationships: [
          {
            foreignKeyName: "asset_shares_shared_by_fkey"
            columns: ["shared_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_shares_shared_with_fkey"
            columns: ["shared_with"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_jobs: {
        Row: {
          attempts: number
          campaign_id: string | null
          created_at: string
          id: string
          idempotency_key: string
          job_type: string
          last_error: string | null
          locked_at: string | null
          locked_by: string | null
          max_attempts: number
          payload: NonNullable<Json>
          run_after: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          campaign_id?: string | null
          created_at?: string
          id?: string
          idempotency_key: string
          job_type: string
          last_error?: string | null
          locked_at?: string | null
          locked_by?: string | null
          max_attempts?: number
          payload?: NonNullable<Json>
          run_after?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          campaign_id?: string | null
          created_at?: string
          id?: string
          idempotency_key?: string
          job_type?: string
          last_error?: string | null
          locked_at?: string | null
          locked_by?: string | null
          max_attempts?: number
          payload?: NonNullable<Json>
          run_after?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_jobs_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_jobs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      avatar_files: {
        Row: {
          avatar_id: string
          created_at: string
          extracted_text: string | null
          extraction_error: string | null
          extraction_status: string
          file_name: string
          file_path: string
          folder_id: string | null
          id: string
          mime_type: string | null
          size_bytes: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_id: string
          created_at?: string
          extracted_text?: string | null
          extraction_error?: string | null
          extraction_status?: string
          file_name: string
          file_path: string
          folder_id?: string | null
          id?: string
          mime_type?: string | null
          size_bytes?: number
          user_id: string
        }
        Update: {
          avatar_id?: string
          created_at?: string
          extracted_text?: string | null
          extraction_error?: string | null
          extraction_status?: string
          file_name?: string
          file_path?: string
          folder_id?: string | null
          id?: string
          mime_type?: string | null
          size_bytes?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "avatar_files_avatar_id_fkey"
            columns: ["avatar_id"]
            isOneToOne: false
            referencedRelation: "avatars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avatar_files_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "avatar_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      avatar_folders: {
        Row: {
          avatar_id: string
          created_at: string
          id: string
          name: string
          parent_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_id: string
          created_at?: string
          id?: string
          name: string
          parent_id?: string | null
          user_id: string
        }
        Update: {
          avatar_id?: string
          created_at?: string
          id?: string
          name?: string
          parent_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "avatar_folders_avatar_id_fkey"
            columns: ["avatar_id"]
            isOneToOne: false
            referencedRelation: "avatars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avatar_folders_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "avatar_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      avatars: {
        Row: {
          audience_type: string | null
          buying_triggers: NonNullable<Json>
          created_at: string
          demographics: NonNullable<Json>
          desires: NonNullable<Json>
          id: string
          industry: string | null
          name: string
          notes: string | null
          objections: NonNullable<Json>
          pain_points: NonNullable<Json>
          psychographics: NonNullable<Json>
          tone_preferences: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          audience_type?: string | null
          buying_triggers?: NonNullable<Json>
          created_at?: string
          demographics?: NonNullable<Json>
          desires?: NonNullable<Json>
          id?: string
          industry?: string | null
          name: string
          notes?: string | null
          objections?: NonNullable<Json>
          pain_points?: NonNullable<Json>
          psychographics?: NonNullable<Json>
          tone_preferences?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          audience_type?: string | null
          buying_triggers?: NonNullable<Json>
          created_at?: string
          demographics?: NonNullable<Json>
          desires?: NonNullable<Json>
          id?: string
          industry?: string | null
          name?: string
          notes?: string | null
          objections?: NonNullable<Json>
          pain_points?: NonNullable<Json>
          psychographics?: NonNullable<Json>
          tone_preferences?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "avatars_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      brand_kits: {
        Row: {
          banned_words: NonNullable<Json>
          colors: NonNullable<Json>
          created_at: string
          fonts: NonNullable<Json>
          id: string
          is_default: boolean
          logo_path: string | null
          name: string
          owner_id: string
          tagline: string | null
          updated_at: string
          voice_tone: string | null
        }
        ComputedFields: never
        Insert: {
          banned_words?: NonNullable<Json>
          colors?: NonNullable<Json>
          created_at?: string
          fonts?: NonNullable<Json>
          id?: string
          is_default?: boolean
          logo_path?: string | null
          name: string
          owner_id: string
          tagline?: string | null
          updated_at?: string
          voice_tone?: string | null
        }
        Update: {
          banned_words?: NonNullable<Json>
          colors?: NonNullable<Json>
          created_at?: string
          fonts?: NonNullable<Json>
          id?: string
          is_default?: boolean
          logo_path?: string | null
          name?: string
          owner_id?: string
          tagline?: string | null
          updated_at?: string
          voice_tone?: string | null
        }
        Relationships: []
      }
      campaign_asset_images: {
        Row: {
          campaign_asset_id: string
          campaign_id: string
          created_at: string
          error_message: string | null
          file_path: string | null
          id: string
          prompt: string | null
          public_url: string | null
          status: string
          updated_at: string
          variation_index: number
        }
        ComputedFields: never
        Insert: {
          campaign_asset_id: string
          campaign_id: string
          created_at?: string
          error_message?: string | null
          file_path?: string | null
          id?: string
          prompt?: string | null
          public_url?: string | null
          status?: string
          updated_at?: string
          variation_index?: number
        }
        Update: {
          campaign_asset_id?: string
          campaign_id?: string
          created_at?: string
          error_message?: string | null
          file_path?: string | null
          id?: string
          prompt?: string | null
          public_url?: string | null
          status?: string
          updated_at?: string
          variation_index?: number
        }
        Relationships: [
          {
            foreignKeyName: "campaign_asset_images_campaign_asset_id_fkey"
            columns: ["campaign_asset_id"]
            isOneToOne: false
            referencedRelation: "campaign_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_asset_images_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_asset_versions: {
        Row: {
          campaign_asset_id: string
          campaign_id: string
          content: NonNullable<Json>
          created_at: string
          created_by: string | null
          file_path: string | null
          id: string
          text_content: string | null
          version_number: number
        }
        ComputedFields: never
        Insert: {
          campaign_asset_id: string
          campaign_id: string
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          file_path?: string | null
          id?: string
          text_content?: string | null
          version_number: number
        }
        Update: {
          campaign_asset_id?: string
          campaign_id?: string
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          file_path?: string | null
          id?: string
          text_content?: string | null
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "campaign_asset_versions_campaign_asset_id_fkey"
            columns: ["campaign_asset_id"]
            isOneToOne: false
            referencedRelation: "campaign_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_asset_versions_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_asset_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_assets: {
        Row: {
          asset_type: string
          campaign_id: string
          content: NonNullable<Json>
          created_at: string
          file_path: string | null
          id: string
          preview_url: string | null
          status: string
          text_content: string | null
          title: string
          updated_at: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          asset_type: string
          campaign_id: string
          content?: NonNullable<Json>
          created_at?: string
          file_path?: string | null
          id?: string
          preview_url?: string | null
          status?: string
          text_content?: string | null
          title: string
          updated_at?: string
          version_number?: number
        }
        Update: {
          asset_type?: string
          campaign_id?: string
          content?: NonNullable<Json>
          created_at?: string
          file_path?: string | null
          id?: string
          preview_url?: string | null
          status?: string
          text_content?: string | null
          title?: string
          updated_at?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "campaign_assets_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_inputs: {
        Row: {
          campaign_id: string
          created_at: string
          file_name: string
          file_path: string
          id: string
          input_type: string
          mime_type: string | null
          size_bytes: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          file_name: string
          file_path: string
          id?: string
          input_type: string
          mime_type?: string | null
          size_bytes?: number | null
          user_id: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          file_name?: string
          file_path?: string
          id?: string
          input_type?: string
          mime_type?: string | null
          size_bytes?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_inputs_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_inputs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          avatar_id: string
          brand_kit_id: string | null
          channel_mix: NonNullable<Json>
          created_at: string
          current_version_number: number
          generation_mode: string
          id: string
          included_avatar_file_ids: string[]
          included_team_file_ids: string[]
          latest_zip_path: string | null
          latest_zip_status: string
          name: string
          notes: string | null
          objective: string | null
          people_profile_access_status: string
          people_profile_purged_at: string | null
          people_profile_version_id: string | null
          product_id: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_id: string
          brand_kit_id?: string | null
          channel_mix?: NonNullable<Json>
          created_at?: string
          current_version_number?: number
          generation_mode?: string
          id?: string
          included_avatar_file_ids?: string[]
          included_team_file_ids?: string[]
          latest_zip_path?: string | null
          latest_zip_status?: string
          name: string
          notes?: string | null
          objective?: string | null
          people_profile_access_status?: string
          people_profile_purged_at?: string | null
          people_profile_version_id?: string | null
          product_id: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_id?: string
          brand_kit_id?: string | null
          channel_mix?: NonNullable<Json>
          created_at?: string
          current_version_number?: number
          generation_mode?: string
          id?: string
          included_avatar_file_ids?: string[]
          included_team_file_ids?: string[]
          latest_zip_path?: string | null
          latest_zip_status?: string
          name?: string
          notes?: string | null
          objective?: string | null
          people_profile_access_status?: string
          people_profile_purged_at?: string | null
          people_profile_version_id?: string | null
          product_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_avatar_id_fkey"
            columns: ["avatar_id"]
            isOneToOne: false
            referencedRelation: "avatars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_brand_kit_id_fkey"
            columns: ["brand_kit_id"]
            isOneToOne: false
            referencedRelation: "brand_kits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_people_profile_version_id_fkey"
            columns: ["people_profile_version_id"]
            isOneToOne: false
            referencedRelation: "people_profile_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_conversations: {
        Row: {
          campaign_id: string
          context_config: NonNullable<Json>
          created_at: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          context_config?: NonNullable<Json>
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          campaign_id?: string
          context_config?: NonNullable<Json>
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_conversations_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_conversations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          role: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          role: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_assets: {
        Row: {
          campaign_id: string
          chat_message_id: string | null
          content: string
          conversation_id: string | null
          created_at: string
          custom_type_label: string | null
          id: string
          images_status: string
          source: string
          structured_content: Json | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          chat_message_id?: string | null
          content: string
          conversation_id?: string | null
          created_at?: string
          custom_type_label?: string | null
          id?: string
          images_status?: string
          source?: string
          structured_content?: Json | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          campaign_id?: string
          chat_message_id?: string | null
          content?: string
          conversation_id?: string | null
          created_at?: string
          custom_type_label?: string | null
          id?: string
          images_status?: string
          source?: string
          structured_content?: Json | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_assets_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_assets_chat_message_id_fkey"
            columns: ["chat_message_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_assets_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "chat_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_assets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      email_notifications: {
        Row: {
          body: string
          campaign_id: string | null
          created_at: string
          id: string
          notification_type: string
          recipient_email: string
          status: string
          subject: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          campaign_id?: string | null
          created_at?: string
          id?: string
          notification_type: string
          recipient_email: string
          status?: string
          subject: string
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          campaign_id?: string | null
          created_at?: string
          id?: string
          notification_type?: string
          recipient_email?: string
          status?: string
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_notifications_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      generation_logs: {
        Row: {
          automation_job_id: string | null
          campaign_id: string | null
          created_at: string
          event_type: string
          id: string
          level: string
          message: string
          metadata: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          automation_job_id?: string | null
          campaign_id?: string | null
          created_at?: string
          event_type: string
          id?: string
          level?: string
          message: string
          metadata?: NonNullable<Json>
          user_id: string
        }
        Update: {
          automation_job_id?: string | null
          campaign_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          level?: string
          message?: string
          metadata?: NonNullable<Json>
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "generation_logs_automation_job_id_fkey"
            columns: ["automation_job_id"]
            isOneToOne: false
            referencedRelation: "automation_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generation_logs_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generation_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_accounts: {
        Row: {
          account_name: string
          account_type: string | null
          can_publish: boolean
          connection_id: string
          created_at: string
          external_account_id: string
          facebook_page_id: string | null
          id: string
          instagram_user_id: string | null
          is_selected: boolean
          last_validated_at: string | null
          platform: string
          profile_picture_url: string | null
          status: string
          tasks: string[]
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          account_name: string
          account_type?: string | null
          can_publish?: boolean
          connection_id: string
          created_at?: string
          external_account_id: string
          facebook_page_id?: string | null
          id?: string
          instagram_user_id?: string | null
          is_selected?: boolean
          last_validated_at?: string | null
          platform: string
          profile_picture_url?: string | null
          status?: string
          tasks?: string[]
          updated_at?: string
          username?: string | null
        }
        Update: {
          account_name?: string
          account_type?: string | null
          can_publish?: boolean
          connection_id?: string
          created_at?: string
          external_account_id?: string
          facebook_page_id?: string | null
          id?: string
          instagram_user_id?: string | null
          is_selected?: boolean
          last_validated_at?: string | null
          platform?: string
          profile_picture_url?: string | null
          status?: string
          tasks?: string[]
          updated_at?: string
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "meta_accounts_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "meta_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_connections: {
        Row: {
          allow_team_admin_publishing: boolean
          created_at: string
          declined_scopes: string[]
          disconnected_at: string | null
          granted_scopes: string[]
          id: string
          last_validated_at: string | null
          meta_display_name: string | null
          meta_user_id: string
          status: string
          team_id: string | null
          token_expires_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allow_team_admin_publishing?: boolean
          created_at?: string
          declined_scopes?: string[]
          disconnected_at?: string | null
          granted_scopes?: string[]
          id?: string
          last_validated_at?: string | null
          meta_display_name?: string | null
          meta_user_id: string
          status?: string
          team_id?: string | null
          token_expires_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          allow_team_admin_publishing?: boolean
          created_at?: string
          declined_scopes?: string[]
          disconnected_at?: string | null
          granted_scopes?: string[]
          id?: string
          last_validated_at?: string | null
          meta_display_name?: string | null
          meta_user_id?: string
          status?: string
          team_id?: string | null
          token_expires_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meta_connections_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meta_connections_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_credentials: {
        Row: {
          connection_id: string
          created_at: string
          credential_kind: string
          encryption_version: number
          id: string
          meta_account_id: string | null
          token_ciphertext: string
          token_expires_at: string | null
          token_iv: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          connection_id: string
          created_at?: string
          credential_kind: string
          encryption_version?: number
          id?: string
          meta_account_id?: string | null
          token_ciphertext: string
          token_expires_at?: string | null
          token_iv: string
          updated_at?: string
        }
        Update: {
          connection_id?: string
          created_at?: string
          credential_kind?: string
          encryption_version?: number
          id?: string
          meta_account_id?: string | null
          token_ciphertext?: string
          token_expires_at?: string | null
          token_iv?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meta_credentials_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "meta_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meta_credentials_meta_account_id_fkey"
            columns: ["meta_account_id"]
            isOneToOne: false
            referencedRelation: "meta_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_data_deletion_requests: {
        Row: {
          completed_at: string | null
          confirmation_code_hash: string
          error_message: string | null
          id: string
          meta_user_id: string | null
          requested_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          confirmation_code_hash: string
          error_message?: string | null
          id?: string
          meta_user_id?: string | null
          requested_at?: string
          status?: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          confirmation_code_hash?: string
          error_message?: string | null
          id?: string
          meta_user_id?: string | null
          requested_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      meta_oauth_states: {
        Row: {
          created_at: string
          expires_at: string
          return_path: string
          state_hash: string
          team_id: string | null
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          return_path?: string
          state_hash: string
          team_id?: string | null
          used_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          return_path?: string
          state_hash?: string
          team_id?: string | null
          used_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meta_oauth_states_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meta_oauth_states_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          id: string
          message: string | null
          read: boolean
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          message?: string | null
          read?: boolean
          title: string
          type: string
          user_id: string
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          message?: string | null
          read?: boolean
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      people_profile_connection_secrets: {
        Row: {
          connection_id: string
          created_at: string
          credential_ciphertext: string
          credential_iv: string
          credential_key_version: number
          rotated_at: string | null
        }
        ComputedFields: never
        Insert: {
          connection_id: string
          created_at?: string
          credential_ciphertext: string
          credential_iv: string
          credential_key_version?: number
          rotated_at?: string | null
        }
        Update: {
          connection_id?: string
          created_at?: string
          credential_ciphertext?: string
          credential_iv?: string
          credential_key_version?: number
          rotated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "people_profile_connection_secrets_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: true
            referencedRelation: "people_profile_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      people_profile_connections: {
        Row: {
          created_at: string
          created_by: string
          id: string
          last_checked_at: string | null
          last_error_code: string | null
          last_synced_at: string | null
          provider: string
          status: string
          team_id: string
          token_prefix: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          last_checked_at?: string | null
          last_error_code?: string | null
          last_synced_at?: string | null
          provider?: string
          status?: string
          team_id: string
          token_prefix?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          last_checked_at?: string | null
          last_error_code?: string | null
          last_synced_at?: string | null
          provider?: string
          status?: string
          team_id?: string
          token_prefix?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "people_profile_connections_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "people_profile_connections_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: true
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      people_profile_files: {
        Row: {
          content: string
          content_sha256: string
          created_at: string
          filename: string
          id: string
          people_profile_version_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          content_sha256: string
          created_at?: string
          filename: string
          id?: string
          people_profile_version_id: string
        }
        Update: {
          content?: string
          content_sha256?: string
          created_at?: string
          filename?: string
          id?: string
          people_profile_version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "people_profile_files_people_profile_version_id_fkey"
            columns: ["people_profile_version_id"]
            isOneToOne: false
            referencedRelation: "people_profile_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      people_profile_purge_objects: {
        Row: {
          attempts: number
          bucket: string
          created_at: string
          deleted_at: string | null
          event_id: string
          id: string
          is_prefix: boolean
          last_error: string | null
          path: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          bucket: string
          created_at?: string
          deleted_at?: string | null
          event_id: string
          id?: string
          is_prefix?: boolean
          last_error?: string | null
          path: string
        }
        Update: {
          attempts?: number
          bucket?: string
          created_at?: string
          deleted_at?: string | null
          event_id?: string
          id?: string
          is_prefix?: boolean
          last_error?: string | null
          path?: string
        }
        Relationships: [
          {
            foreignKeyName: "people_profile_purge_objects_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "people_profile_revocation_events"
            referencedColumns: ["id"]
          },
        ]
      }
      people_profile_revocation_events: {
        Row: {
          attempts: number
          completed_at: string | null
          connection_id: string
          counters: NonNullable<Json>
          created_at: string
          detected_at: string
          display_name: string | null
          event_key: string
          external_person_id: string | null
          id: string
          last_error: string | null
          people_profile_id: string | null
          retention_allowed: boolean
          state: string
          team_id: string
          trigger_source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          completed_at?: string | null
          connection_id: string
          counters?: NonNullable<Json>
          created_at?: string
          detected_at?: string
          display_name?: string | null
          event_key: string
          external_person_id?: string | null
          id?: string
          last_error?: string | null
          people_profile_id?: string | null
          retention_allowed: boolean
          state?: string
          team_id: string
          trigger_source: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          completed_at?: string | null
          connection_id?: string
          counters?: NonNullable<Json>
          created_at?: string
          detected_at?: string
          display_name?: string | null
          event_key?: string
          external_person_id?: string | null
          id?: string
          last_error?: string | null
          people_profile_id?: string | null
          retention_allowed?: boolean
          state?: string
          team_id?: string
          trigger_source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "people_profile_revocation_events_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "people_profile_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "people_profile_revocation_events_people_profile_id_fkey"
            columns: ["people_profile_id"]
            isOneToOne: false
            referencedRelation: "people_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "people_profile_revocation_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      people_profile_versions: {
        Row: {
          external_profile_id: string
          id: string
          imported_at: string
          people_profile_id: string
          published_at: string | null
          schema_version: number
          version: number
        }
        ComputedFields: never
        Insert: {
          external_profile_id: string
          id?: string
          imported_at?: string
          people_profile_id: string
          published_at?: string | null
          schema_version: number
          version: number
        }
        Update: {
          external_profile_id?: string
          id?: string
          imported_at?: string
          people_profile_id?: string
          published_at?: string | null
          schema_version?: number
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "people_profile_versions_people_profile_id_fkey"
            columns: ["people_profile_id"]
            isOneToOne: false
            referencedRelation: "people_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      people_profiles: {
        Row: {
          allow_output_retention: boolean
          availability: string
          connection_id: string
          created_at: string
          current_version_id: string | null
          display_name: string
          external_person_id: string
          id: string
          last_consent_updated_at: string | null
          last_seen_at: string | null
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allow_output_retention?: boolean
          availability?: string
          connection_id: string
          created_at?: string
          current_version_id?: string | null
          display_name: string
          external_person_id: string
          id?: string
          last_consent_updated_at?: string | null
          last_seen_at?: string | null
          team_id: string
          updated_at?: string
        }
        Update: {
          allow_output_retention?: boolean
          availability?: string
          connection_id?: string
          created_at?: string
          current_version_id?: string | null
          display_name?: string
          external_person_id?: string
          id?: string
          last_consent_updated_at?: string | null
          last_seen_at?: string | null
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "people_profiles_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "people_profile_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "people_profiles_current_version_fk"
            columns: ["current_version_id"]
            isOneToOne: false
            referencedRelation: "people_profile_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "people_profiles_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      product_files: {
        Row: {
          created_at: string
          extracted_text: string | null
          extraction_error: string | null
          extraction_status: string
          file_name: string
          file_path: string
          folder_id: string | null
          id: string
          mime_type: string | null
          product_id: string
          size_bytes: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          extracted_text?: string | null
          extraction_error?: string | null
          extraction_status?: string
          file_name: string
          file_path: string
          folder_id?: string | null
          id?: string
          mime_type?: string | null
          product_id: string
          size_bytes?: number
          user_id: string
        }
        Update: {
          created_at?: string
          extracted_text?: string | null
          extraction_error?: string | null
          extraction_status?: string
          file_name?: string
          file_path?: string
          folder_id?: string | null
          id?: string
          mime_type?: string | null
          product_id?: string
          size_bytes?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_files_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "product_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_files_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_folders: {
        Row: {
          created_at: string
          id: string
          name: string
          parent_id: string | null
          product_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          parent_id?: string | null
          product_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          parent_id?: string | null
          product_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_folders_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "product_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_folders_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          benefits: NonNullable<Json>
          brand_voice: string | null
          call_to_action: string | null
          category: string | null
          created_at: string
          description: string
          id: string
          key_features: NonNullable<Json>
          name: string
          notes: string | null
          offer_details: string | null
          pricing: string | null
          updated_at: string
          user_id: string
          usp: string | null
        }
        ComputedFields: never
        Insert: {
          benefits?: NonNullable<Json>
          brand_voice?: string | null
          call_to_action?: string | null
          category?: string | null
          created_at?: string
          description?: string
          id?: string
          key_features?: NonNullable<Json>
          name: string
          notes?: string | null
          offer_details?: string | null
          pricing?: string | null
          updated_at?: string
          user_id: string
          usp?: string | null
        }
        Update: {
          benefits?: NonNullable<Json>
          brand_voice?: string | null
          call_to_action?: string | null
          category?: string | null
          created_at?: string
          description?: string
          id?: string
          key_features?: NonNullable<Json>
          name?: string
          notes?: string | null
          offer_details?: string | null
          pricing?: string | null
          updated_at?: string
          user_id?: string
          usp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          active_team_id: string | null
          avatar_url: string | null
          created_at: string
          email: string
          full_name: string | null
          id: string
          notification_preferences: NonNullable<Json>
          role: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_team_id?: string | null
          avatar_url?: string | null
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          notification_preferences?: NonNullable<Json>
          role?: string
          updated_at?: string
        }
        Update: {
          active_team_id?: string | null
          avatar_url?: string | null
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          notification_preferences?: NonNullable<Json>
          role?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_active_team_id_fkey"
            columns: ["active_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      social_post_prepared_media: {
        Row: {
          ai_generated: boolean
          bucket: string
          byte_size: number
          created_at: string
          height: number
          id: string
          mime_type: string
          path: string
          prepared_at: string
          retention_until: string | null
          social_post_id: string
          source_hash: string
          source_image_id: string
          updated_at: string
          width: number
        }
        ComputedFields: never
        Insert: {
          ai_generated?: boolean
          bucket: string
          byte_size: number
          created_at?: string
          height: number
          id?: string
          mime_type: string
          path: string
          prepared_at?: string
          retention_until?: string | null
          social_post_id: string
          source_hash: string
          source_image_id: string
          updated_at?: string
          width: number
        }
        Update: {
          ai_generated?: boolean
          bucket?: string
          byte_size?: number
          created_at?: string
          height?: number
          id?: string
          mime_type?: string
          path?: string
          prepared_at?: string
          retention_until?: string | null
          social_post_id?: string
          source_hash?: string
          source_image_id?: string
          updated_at?: string
          width?: number
        }
        Relationships: [
          {
            foreignKeyName: "social_post_prepared_media_social_post_id_fkey"
            columns: ["social_post_id"]
            isOneToOne: false
            referencedRelation: "social_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_post_prepared_media_source_image_id_fkey"
            columns: ["source_image_id"]
            isOneToOne: false
            referencedRelation: "campaign_asset_images"
            referencedColumns: ["id"]
          },
        ]
      }
      social_post_targets: {
        Row: {
          attempt_count: number
          caption_override: string | null
          created_at: string
          external_permalink: string | null
          external_post_id: string | null
          id: string
          idempotency_key: string
          instagram_container_id: string | null
          last_error: string | null
          locked_at: string | null
          locked_by: string | null
          max_attempts: number
          meta_account_id: string
          meta_error_code: number | null
          meta_error_subcode: number | null
          next_attempt_at: string
          platform: string
          published_at: string | null
          social_post_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          caption_override?: string | null
          created_at?: string
          external_permalink?: string | null
          external_post_id?: string | null
          id?: string
          idempotency_key: string
          instagram_container_id?: string | null
          last_error?: string | null
          locked_at?: string | null
          locked_by?: string | null
          max_attempts?: number
          meta_account_id: string
          meta_error_code?: number | null
          meta_error_subcode?: number | null
          next_attempt_at?: string
          platform: string
          published_at?: string | null
          social_post_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          attempt_count?: number
          caption_override?: string | null
          created_at?: string
          external_permalink?: string | null
          external_post_id?: string | null
          id?: string
          idempotency_key?: string
          instagram_container_id?: string | null
          last_error?: string | null
          locked_at?: string | null
          locked_by?: string | null
          max_attempts?: number
          meta_account_id?: string
          meta_error_code?: number | null
          meta_error_subcode?: number | null
          next_attempt_at?: string
          platform?: string
          published_at?: string | null
          social_post_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_post_targets_meta_account_id_fkey"
            columns: ["meta_account_id"]
            isOneToOne: false
            referencedRelation: "meta_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_post_targets_social_post_id_fkey"
            columns: ["social_post_id"]
            isOneToOne: false
            referencedRelation: "social_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      social_posts: {
        Row: {
          ai_generated: boolean
          campaign_asset_id: string | null
          campaign_asset_image_id: string | null
          campaign_id: string | null
          cancelled_at: string | null
          caption_snapshot: string
          created_at: string
          created_by: string
          id: string
          last_error: string | null
          media_bucket: string
          media_mime_type: string | null
          media_path: string
          published_at: string | null
          scheduled_at: string
          scheduled_timezone: string
          status: string
          team_id: string | null
          title: string | null
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_generated?: boolean
          campaign_asset_id?: string | null
          campaign_asset_image_id?: string | null
          campaign_id?: string | null
          cancelled_at?: string | null
          caption_snapshot: string
          created_at?: string
          created_by: string
          id?: string
          last_error?: string | null
          media_bucket: string
          media_mime_type?: string | null
          media_path: string
          published_at?: string | null
          scheduled_at: string
          scheduled_timezone: string
          status?: string
          team_id?: string | null
          title?: string | null
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          ai_generated?: boolean
          campaign_asset_id?: string | null
          campaign_asset_image_id?: string | null
          campaign_id?: string | null
          cancelled_at?: string | null
          caption_snapshot?: string
          created_at?: string
          created_by?: string
          id?: string
          last_error?: string | null
          media_bucket?: string
          media_mime_type?: string | null
          media_path?: string
          published_at?: string | null
          scheduled_at?: string
          scheduled_timezone?: string
          status?: string
          team_id?: string | null
          title?: string | null
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_posts_campaign_asset_id_fkey"
            columns: ["campaign_asset_id"]
            isOneToOne: false
            referencedRelation: "campaign_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_posts_campaign_asset_image_id_fkey"
            columns: ["campaign_asset_image_id"]
            isOneToOne: false
            referencedRelation: "campaign_asset_images"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_posts_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_posts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_posts_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_posts_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_posts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      social_publish_attempts: {
        Row: {
          attempt_number: number
          completed_at: string | null
          created_at: string
          http_status: number | null
          id: string
          message: string | null
          meta_error_code: number | null
          meta_error_subcode: number | null
          metadata: NonNullable<Json>
          outcome: string | null
          started_at: string
          target_id: string
        }
        ComputedFields: never
        Insert: {
          attempt_number: number
          completed_at?: string | null
          created_at?: string
          http_status?: number | null
          id?: string
          message?: string | null
          meta_error_code?: number | null
          meta_error_subcode?: number | null
          metadata?: NonNullable<Json>
          outcome?: string | null
          started_at?: string
          target_id: string
        }
        Update: {
          attempt_number?: number
          completed_at?: string | null
          created_at?: string
          http_status?: number | null
          id?: string
          message?: string | null
          meta_error_code?: number | null
          meta_error_subcode?: number | null
          metadata?: NonNullable<Json>
          outcome?: string | null
          started_at?: string
          target_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_publish_attempts_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "social_post_targets"
            referencedColumns: ["id"]
          },
        ]
      }
      standalone_asset_images: {
        Row: {
          created_at: string
          error_message: string | null
          file_path: string | null
          height: number | null
          id: string
          mime_type: string | null
          prompt: string | null
          standalone_asset_id: string
          status: string
          updated_at: string
          variation_index: number
          width: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          file_path?: string | null
          height?: number | null
          id?: string
          mime_type?: string | null
          prompt?: string | null
          standalone_asset_id: string
          status?: string
          updated_at?: string
          variation_index: number
          width?: number | null
        }
        Update: {
          created_at?: string
          error_message?: string | null
          file_path?: string | null
          height?: number | null
          id?: string
          mime_type?: string | null
          prompt?: string | null
          standalone_asset_id?: string
          status?: string
          updated_at?: string
          variation_index?: number
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "standalone_asset_images_standalone_asset_id_fkey"
            columns: ["standalone_asset_id"]
            isOneToOne: false
            referencedRelation: "standalone_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      standalone_asset_versions: {
        Row: {
          content: NonNullable<Json>
          created_at: string
          created_by: string | null
          id: string
          standalone_asset_id: string
          text_content: string | null
          version_number: number
        }
        ComputedFields: never
        Insert: {
          content: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          standalone_asset_id: string
          text_content?: string | null
          version_number: number
        }
        Update: {
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          standalone_asset_id?: string
          text_content?: string | null
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "standalone_asset_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "standalone_asset_versions_standalone_asset_id_fkey"
            columns: ["standalone_asset_id"]
            isOneToOne: false
            referencedRelation: "standalone_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      standalone_assets: {
        Row: {
          asset_type: string
          content: NonNullable<Json>
          created_at: string
          id: string
          source_conversation_id: string | null
          source_message_id: string | null
          status: string
          text_content: string | null
          title: string
          updated_at: string
          user_id: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          asset_type: string
          content: NonNullable<Json>
          created_at?: string
          id?: string
          source_conversation_id?: string | null
          source_message_id?: string | null
          status?: string
          text_content?: string | null
          title: string
          updated_at?: string
          user_id: string
          version_number?: number
        }
        Update: {
          asset_type?: string
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          source_conversation_id?: string | null
          source_message_id?: string | null
          status?: string
          text_content?: string | null
          title?: string
          updated_at?: string
          user_id?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "standalone_assets_source_conversation_id_fkey"
            columns: ["source_conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_chat_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "standalone_assets_source_message_id_fkey"
            columns: ["source_message_id"]
            isOneToOne: false
            referencedRelation: "ai_chat_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "standalone_assets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      team_files: {
        Row: {
          created_at: string
          extracted_text: string | null
          extraction_error: string | null
          extraction_status: string
          file_name: string
          file_path: string
          id: string
          mime_type: string | null
          size_bytes: number
          team_id: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          extracted_text?: string | null
          extraction_error?: string | null
          extraction_status?: string
          file_name: string
          file_path: string
          id?: string
          mime_type?: string | null
          size_bytes?: number
          team_id: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          extracted_text?: string | null
          extraction_error?: string | null
          extraction_status?: string
          file_name?: string
          file_path?: string
          id?: string
          mime_type?: string | null
          size_bytes?: number
          team_id?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_files_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      team_invitations: {
        Row: {
          created_at: string
          email: string | null
          expires_at: string
          id: string
          invited_by: string
          status: string
          team_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          expires_at?: string
          id?: string
          invited_by: string
          status?: string
          team_id: string
          token?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          expires_at?: string
          id?: string
          invited_by?: string
          status?: string
          team_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_invitations_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          id: string
          invited_by: string | null
          join_source: string
          joined_at: string
          role: string
          status: string
          team_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          invited_by?: string | null
          join_source?: string
          joined_at?: string
          role?: string
          status?: string
          team_id: string
          user_id: string
        }
        Update: {
          id?: string
          invited_by?: string | null
          join_source?: string
          joined_at?: string
          role?: string
          status?: string
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string
          id: string
          max_members: number
          name: string
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          max_members?: number
          name: string
          owner_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          max_members?: number
          name?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teams_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      social_publish_health: {
        Row: {
          cron_job_name: string | null
          cron_last_run_at: string | null
          cron_last_run_status: string | null
          cron_schedule: string | null
          due_count: number | null
          failed_count: number | null
          publishing_count: number | null
          retry_wait_count: number | null
          scheduled_count: number | null
          stale_lock_count: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      admin_create_team_product: {
        Args: { p_payload: Json; p_team_id: string }
        Returns: {
          benefits: NonNullable<Json>
          brand_voice: string | null
          call_to_action: string | null
          category: string | null
          created_at: string
          description: string
          id: string
          key_features: NonNullable<Json>
          name: string
          notes: string | null
          offer_details: string | null
          pricing: string | null
          updated_at: string
          user_id: string
          usp: string | null
        }
        SetofOptions: {
          from: "*"
          to: "products"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_join_team: {
        Args: { p_team_id: string }
        Returns: {
          id: string
          invited_by: string | null
          join_source: string
          joined_at: string
          role: string
          status: string
          team_id: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "team_members"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_leave_team: { Args: { p_team_id: string }; Returns: undefined }
      admin_run_social_dispatch_now: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      admin_social_publish_health: {
        Args: Record<PropertyKey, never>
        Returns: {
          cron_job_name: string
          cron_last_run_at: string
          cron_last_run_status: string
          cron_schedule: string
          due_count: number
          failed_count: number
          publishing_count: number
          retry_wait_count: number
          scheduled_count: number
          stale_lock_count: number
        }[]
      }
      campaign_set_people_profile_version: {
        Args: { p_campaign_id: string; p_version_id: string }
        Returns: {
          avatar_id: string
          brand_kit_id: string | null
          channel_mix: NonNullable<Json>
          created_at: string
          current_version_number: number
          generation_mode: string
          id: string
          included_avatar_file_ids: string[]
          included_team_file_ids: string[]
          latest_zip_path: string | null
          latest_zip_status: string
          name: string
          notes: string | null
          objective: string | null
          people_profile_access_status: string
          people_profile_purged_at: string | null
          people_profile_version_id: string | null
          product_id: string
          status: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "campaigns"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      can_manage_meta_connection: {
        Args: { _conn_id: string; _uid: string }
        Returns: boolean
      }
      can_manage_social_post: {
        Args: { _post_id: string; _uid: string }
        Returns: boolean
      }
      can_read_meta_connection: {
        Args: { _conn_id: string; _uid: string }
        Returns: boolean
      }
      can_read_social_post: {
        Args: { _post_id: string; _uid: string }
        Returns: boolean
      }
      cancel_user_job: {
        Args: { p_job_id: string }
        Returns: {
          attempts: number
          campaign_id: string | null
          created_at: string
          id: string
          idempotency_key: string
          job_type: string
          last_error: string | null
          locked_at: string | null
          locked_by: string | null
          max_attempts: number
          payload: NonNullable<Json>
          run_after: string
          status: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "automation_jobs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      claim_due_social_targets: {
        Args: { batch_size: number; worker_id: string }
        Returns: {
          attempt_count: number
          caption_override: string | null
          created_at: string
          external_permalink: string | null
          external_post_id: string | null
          id: string
          idempotency_key: string
          instagram_container_id: string | null
          last_error: string | null
          locked_at: string | null
          locked_by: string | null
          max_attempts: number
          meta_account_id: string
          meta_error_code: number | null
          meta_error_subcode: number | null
          next_attempt_at: string
          platform: string
          published_at: string | null
          social_post_id: string
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "social_post_targets"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      cleanup_expired_meta_oauth_states: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      clear_user_succeeded_jobs: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      consume_meta_oauth_state: {
        Args: { _state_hash: string }
        Returns: {
          expires_at: string
          return_path: string
          state_hash: string
          team_id: string
          user_id: string
        }[]
      }
      delete_user_job: { Args: { p_job_id: string }; Returns: undefined }
      demote_team_member: {
        Args: { p_member_user_id: string; p_team_id: string }
        Returns: {
          id: string
          invited_by: string | null
          join_source: string
          joined_at: string
          role: string
          status: string
          team_id: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "team_members"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      get_invitation_preview: {
        Args: { p_token: string }
        Returns: {
          email: string
          expires_at: string
          inviter_name: string
          status: string
          team_name: string
        }[]
      }
      get_public_app_setting: { Args: { p_key: string }; Returns: Json }
      get_team_member_ids: {
        Args: { p_team_id: string }
        Returns: {
          user_id: string
        }[]
      }
      is_active_member_of_owner: {
        Args: { _member_id: string; _owner_user_id: string }
        Returns: boolean
      }
      is_active_member_of_team: {
        Args: { _team_id: string; _user_id: string }
        Returns: boolean
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      is_owner_of_team: {
        Args: { _team_id: string; _user_id: string }
        Returns: boolean
      }
      is_team_admin_of_member: {
        Args: { _admin_uid: string; _member_uid: string }
        Returns: boolean
      }
      is_team_member_or_owner: {
        Args: { _actor_uid: string; _team_id: string }
        Returns: boolean
      }
      is_team_owner_of_member: {
        Args: { _member_user_id: string; _owner_id: string }
        Returns: boolean
      }
      is_team_owner_or_admin: {
        Args: { _actor_uid: string; _team_id: string }
        Returns: boolean
      }
      is_team_owner_or_admin_of_member: {
        Args: { _actor_uid: string; _member_uid: string }
        Returns: boolean
      }
      meta_disconnect_local: {
        Args: { _connection_id: string }
        Returns: undefined
      }
      owns_ai_chat_conversation: {
        Args: { _conversation_id: string; _uid: string }
        Returns: boolean
      }
      owns_ai_chat_message: {
        Args: { _message_id: string; _uid: string }
        Returns: boolean
      }
      owns_standalone_asset: {
        Args: { _asset_id: string; _uid: string }
        Returns: boolean
      }
      people_profile_complete_event: {
        Args: { p_event_id: string }
        Returns: boolean
      }
      people_profile_import_snapshot: {
        Args: {
          p_allow_output_retention?: boolean
          p_connection_id: string
          p_display_name: string
          p_external_person_id: string
          p_external_profile_id: string
          p_files: Json
          p_last_consent_updated_at?: string
          p_published_at?: string
          p_schema_version: number
          p_version: number
        }
        Returns: string
      }
      people_profile_purge_event: {
        Args: { p_event_id: string }
        Returns: Json
      }
      people_profile_reconcile: {
        Args: {
          p_connection_id: string
          p_external_person_ids: string[]
          p_listing_complete: boolean
        }
        Returns: number
      }
      people_profile_record_revocations: {
        Args: {
          p_connection_id: string
          p_connection_revoked?: boolean
          p_event_key?: string
          p_person_ids: string[]
          p_trigger: string
        }
        Returns: number
      }
      pick_next_job: {
        Args: { worker_id: string }
        Returns: {
          attempts: number
          campaign_id: string | null
          created_at: string
          id: string
          idempotency_key: string
          job_type: string
          last_error: string | null
          locked_at: string | null
          locked_by: string | null
          max_attempts: number
          payload: NonNullable<Json>
          run_after: string
          status: string
          updated_at: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "automation_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      promote_team_member: {
        Args: { p_member_user_id: string; p_team_id: string }
        Returns: {
          id: string
          invited_by: string | null
          join_source: string
          joined_at: string
          role: string
          status: string
          team_id: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "team_members"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      retry_user_job: {
        Args: { p_job_id: string }
        Returns: {
          attempts: number
          campaign_id: string | null
          created_at: string
          id: string
          idempotency_key: string
          job_type: string
          last_error: string | null
          locked_at: string | null
          locked_by: string | null
          max_attempts: number
          payload: NonNullable<Json>
          run_after: string
          status: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "automation_jobs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_ai_chat_output_as_asset: {
        Args: { p_message_id: string }
        Returns: string
      }
      social_post_cancel: { Args: { p_post_id: string }; Returns: Json }
      social_post_reschedule: {
        Args: { p_new_tz: string; p_new_utc: string; p_post_id: string }
        Returns: Json
      }
      social_post_target_retry: { Args: { p_target_id: string }; Returns: Json }
      standalone_asset_commit_version: {
        Args: {
          p_actor: string
          p_asset_id: string
          p_content: Json
          p_source: string
          p_text_content: string
        }
        Returns: {
          asset_type: string
          content: NonNullable<Json>
          created_at: string
          id: string
          source_conversation_id: string | null
          source_message_id: string | null
          status: string
          text_content: string | null
          title: string
          updated_at: string
          user_id: string
          version_number: number
        }
        SetofOptions: {
          from: "*"
          to: "standalone_assets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      standalone_asset_restore_version: {
        Args: { p_asset_id: string; p_version_number: number }
        Returns: {
          asset_type: string
          content: NonNullable<Json>
          created_at: string
          id: string
          source_conversation_id: string | null
          source_message_id: string | null
          status: string
          text_content: string | null
          title: string
          updated_at: string
          user_id: string
          version_number: number
        }
        SetofOptions: {
          from: "*"
          to: "standalone_assets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      standalone_asset_save_edit: {
        Args: { p_asset_id: string; p_content: Json; p_text_content: string }
        Returns: {
          asset_type: string
          content: NonNullable<Json>
          created_at: string
          id: string
          source_conversation_id: string | null
          source_message_id: string | null
          status: string
          text_content: string | null
          title: string
          updated_at: string
          user_id: string
          version_number: number
        }
        SetofOptions: {
          from: "*"
          to: "standalone_assets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      transfer_team_ownership: {
        Args: { p_new_owner_id: string; p_team_id: string }
        Returns: {
          created_at: string
          id: string
          max_members: number
          name: string
          owner_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "teams"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      trigger_people_profile_reconcile: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      trigger_social_publish_dispatch: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
