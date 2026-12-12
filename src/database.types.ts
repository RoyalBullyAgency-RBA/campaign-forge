export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      clients: {
        Row: {
          added_at: string;
          address: string | null;
          business_name: string | null;
          colours: NonNullable<Json>;
          doubts: NonNullable<Json>;
          edited_at: string;
          edited_by: string | null;
          email: string | null;
          id: string;
          logo_dark_file: string | null;
          logo_dark_name: string | null;
          logo_light_file: string | null;
          logo_light_name: string | null;
          name: string;
          phone: string | null;
          version: number;
          voice_model: Database["public"]["Enums"]["voice_model"];
          website: string | null;
          edited_by_name: string | null;
        };
        ComputedFields: "edited_by_name";
        Insert: {
          added_at?: string;
          address?: string | null;
          business_name?: string | null;
          colours?: NonNullable<Json>;
          doubts?: NonNullable<Json>;
          edited_at?: string;
          edited_by?: string | null;
          email?: string | null;
          id?: string;
          logo_dark_file?: string | null;
          logo_dark_name?: string | null;
          logo_light_file?: string | null;
          logo_light_name?: string | null;
          name: string;
          phone?: string | null;
          version?: number;
          voice_model?: Database["public"]["Enums"]["voice_model"];
          website?: string | null;
        };
        Update: {
          added_at?: string;
          address?: string | null;
          business_name?: string | null;
          colours?: NonNullable<Json>;
          doubts?: NonNullable<Json>;
          edited_at?: string;
          edited_by?: string | null;
          email?: string | null;
          id?: string;
          logo_dark_file?: string | null;
          logo_dark_name?: string | null;
          logo_light_file?: string | null;
          logo_light_name?: string | null;
          name?: string;
          phone?: string | null;
          version?: number;
          voice_model?: Database["public"]["Enums"]["voice_model"];
          website?: string | null;
        };
        Relationships: [];
      };
      invites: {
        Row: {
          id: string;
          made_at: string;
          made_by: string | null;
          role: Database["public"]["Enums"]["team_role"];
          token: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          made_at?: string;
          made_by?: string | null;
          role: Database["public"]["Enums"]["team_role"];
          token?: string;
        };
        Update: {
          id?: string;
          made_at?: string;
          made_by?: string | null;
          role?: Database["public"]["Enums"]["team_role"];
          token?: string;
        };
        Relationships: [];
      };
      people: {
        Row: {
          added_at: string;
          client_id: string;
          id: string;
          name: string;
          photos: NonNullable<Json>;
          say_as: string | null;
          title: string | null;
          version: number;
          voice_id: string;
          voice_kind: Database["public"]["Enums"]["voice_kind"];
          voice_name: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          client_id: string;
          id?: string;
          name: string;
          photos?: NonNullable<Json>;
          say_as?: string | null;
          title?: string | null;
          version?: number;
          voice_id: string;
          voice_kind: Database["public"]["Enums"]["voice_kind"];
          voice_name: string;
        };
        Update: {
          added_at?: string;
          client_id?: string;
          id?: string;
          name?: string;
          photos?: NonNullable<Json>;
          say_as?: string | null;
          title?: string | null;
          version?: number;
          voice_id?: string;
          voice_kind?: Database["public"]["Enums"]["voice_kind"];
          voice_name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "people_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
        ];
      };
      reel_cover_saves: {
        Row: {
          crop: NonNullable<Json>;
          picture: NonNullable<Json>;
          reel_id: string;
          saved_at: string;
        };
        ComputedFields: never;
        Insert: {
          crop: NonNullable<Json>;
          picture: NonNullable<Json>;
          reel_id: string;
          saved_at: string;
        };
        Update: {
          crop?: NonNullable<Json>;
          picture?: NonNullable<Json>;
          reel_id?: string;
          saved_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reel_cover_saves_reel_id_fkey";
            columns: ["reel_id"];
            isOneToOne: false;
            referencedRelation: "reels";
            referencedColumns: ["id"];
          },
        ];
      };
      reel_files: {
        Row: {
          file: string;
          kept_at: string;
          reel_id: string;
        };
        ComputedFields: never;
        Insert: {
          file: string;
          kept_at?: string;
          reel_id: string;
        };
        Update: {
          file?: string;
          kept_at?: string;
          reel_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reel_files_reel_id_fkey";
            columns: ["reel_id"];
            isOneToOne: false;
            referencedRelation: "reels";
            referencedColumns: ["id"];
          },
        ];
      };
      reel_hooks: {
        Row: {
          cost_dollars: number | null;
          file: string;
          generation: string | null;
          look: string | null;
          made_at: string;
          made_by: string | null;
          name: string | null;
          picture: Json | null;
          reel_id: string;
          source: string;
          words: string | null;
        };
        ComputedFields: never;
        Insert: {
          cost_dollars?: number | null;
          file: string;
          generation?: string | null;
          look?: string | null;
          made_at?: string;
          made_by?: string | null;
          name?: string | null;
          picture?: Json | null;
          reel_id: string;
          source: string;
          words?: string | null;
        };
        Update: {
          cost_dollars?: number | null;
          file?: string;
          generation?: string | null;
          look?: string | null;
          made_at?: string;
          made_by?: string | null;
          name?: string | null;
          picture?: Json | null;
          reel_id?: string;
          source?: string;
          words?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "reel_hooks_file_fkey";
            columns: ["file"];
            isOneToOne: true;
            referencedRelation: "reel_files";
            referencedColumns: ["file"];
          },
          {
            foreignKeyName: "reel_hooks_reel_id_fkey";
            columns: ["reel_id"];
            isOneToOne: false;
            referencedRelation: "reels";
            referencedColumns: ["id"];
          },
        ];
      };
      reel_pictures: {
        Row: {
          cost_dollars: number;
          file: string;
          generation: string;
          made_at: string;
          made_by: string | null;
          model: string;
          prompt: NonNullable<Json>;
          reel_id: string;
          reference_photos: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          cost_dollars: number;
          file: string;
          generation: string;
          made_at?: string;
          made_by?: string | null;
          model: string;
          prompt: NonNullable<Json>;
          reel_id: string;
          reference_photos?: NonNullable<Json>;
        };
        Update: {
          cost_dollars?: number;
          file?: string;
          generation?: string;
          made_at?: string;
          made_by?: string | null;
          model?: string;
          prompt?: NonNullable<Json>;
          reel_id?: string;
          reference_photos?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "reel_pictures_file_fkey";
            columns: ["file"];
            isOneToOne: true;
            referencedRelation: "reel_files";
            referencedColumns: ["file"];
          },
          {
            foreignKeyName: "reel_pictures_reel_id_fkey";
            columns: ["reel_id"];
            isOneToOne: false;
            referencedRelation: "reels";
            referencedColumns: ["id"];
          },
        ];
      };
      reel_steps: {
        Row: {
          reel_id: string;
          saved: NonNullable<Json>;
          saved_at: string | null;
          saved_by: string | null;
          step: Database["public"]["Enums"]["reel_step"];
          version: number;
          saved_by_name: string | null;
        };
        ComputedFields: "saved_by_name";
        Insert: {
          reel_id: string;
          saved?: NonNullable<Json>;
          saved_at?: string | null;
          saved_by?: string | null;
          step: Database["public"]["Enums"]["reel_step"];
          version?: number;
        };
        Update: {
          reel_id?: string;
          saved?: NonNullable<Json>;
          saved_at?: string | null;
          saved_by?: string | null;
          step?: Database["public"]["Enums"]["reel_step"];
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "reel_steps_reel_id_fkey";
            columns: ["reel_id"];
            isOneToOne: false;
            referencedRelation: "reels";
            referencedColumns: ["id"];
          },
        ];
      };
      reel_uploads: {
        Row: {
          file: string;
          name: string;
          reel_id: string;
          uploaded_at: string;
        };
        ComputedFields: never;
        Insert: {
          file: string;
          name: string;
          reel_id: string;
          uploaded_at?: string;
        };
        Update: {
          file?: string;
          name?: string;
          reel_id?: string;
          uploaded_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reel_uploads_file_fkey";
            columns: ["file"];
            isOneToOne: true;
            referencedRelation: "reel_files";
            referencedColumns: ["file"];
          },
          {
            foreignKeyName: "reel_uploads_reel_id_fkey";
            columns: ["reel_id"];
            isOneToOne: false;
            referencedRelation: "reels";
            referencedColumns: ["id"];
          },
        ];
      };
      reels: {
        Row: {
          added_at: string;
          client_id: string;
          edited_at: string;
          edited_by: string | null;
          id: string;
          last_editor_name: string | null;
        };
        ComputedFields: "last_editor_name";
        Insert: {
          added_at?: string;
          client_id: string;
          edited_at?: string;
          edited_by?: string | null;
          id?: string;
        };
        Update: {
          added_at?: string;
          client_id?: string;
          edited_at?: string;
          edited_by?: string | null;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reels_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
        ];
      };
      reference_objects: {
        Row: {
          added_at: string;
          client_id: string;
          id: string;
          name: string;
          photos: NonNullable<Json>;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          client_id: string;
          id?: string;
          name: string;
          photos?: NonNullable<Json>;
          version?: number;
        };
        Update: {
          added_at?: string;
          client_id?: string;
          id?: string;
          name?: string;
          photos?: NonNullable<Json>;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "reference_objects_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
        ];
      };
      teammates: {
        Row: {
          joined_at: string;
          name: string;
          role: Database["public"]["Enums"]["team_role"];
          user_id: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          joined_at?: string;
          name: string;
          role: Database["public"]["Enums"]["team_role"];
          user_id: string;
          version?: number;
        };
        Update: {
          joined_at?: string;
          name?: string;
          role?: Database["public"]["Enums"]["team_role"];
          user_id?: string;
          version?: number;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      are_colours: { Args: { colours: Json }; Returns: boolean };
      are_doubts: { Args: { doubts: Json }; Returns: boolean };
      are_photos: { Args: { client: string; photos: Json }; Returns: boolean };
      are_reel_words: { Args: { words: Json }; Returns: boolean };
      edited_by_name: {
        Args: {
          client: Omit<
            Database["public"]["Tables"]["clients"]["Row"],
            Database["public"]["Tables"]["clients"]["ComputedFields"]
          >;
        };
        Returns: string;
      };
      invite_role: { Args: { link: string }; Returns: Database["public"]["Enums"]["team_role"] };
      is_reel_cover: { Args: { cover: Json; reel: string }; Returns: boolean };
      is_reel_hook: { Args: { hook: Json; reel: string }; Returns: boolean };
      join_team: {
        Args: { link: string; name: string };
        Returns: Database["public"]["Enums"]["team_role"];
      };
      last_editor_name: {
        Args: {
          reel: Omit<
            Database["public"]["Tables"]["reels"]["Row"],
            Database["public"]["Tables"]["reels"]["ComputedFields"]
          >;
        };
        Returns: string;
      };
      may_manage: { Args: { target: Database["public"]["Enums"]["team_role"] }; Returns: boolean };
      my_role: {
        Args: Record<PropertyKey, never>;
        Returns: Database["public"]["Enums"]["team_role"];
      };
      remove_teammate: { Args: { teammate: string }; Returns: boolean };
      runs_clients: { Args: Record<PropertyKey, never>; Returns: boolean };
      saved_by_name: {
        Args: {
          step: Omit<
            Database["public"]["Tables"]["reel_steps"]["Row"],
            Database["public"]["Tables"]["reel_steps"]["ComputedFields"]
          >;
        };
        Returns: string;
      };
      set_role: {
        Args: {
          new_role: Database["public"]["Enums"]["team_role"];
          read_version: number;
          teammate: string;
        };
        Returns: boolean;
      };
      start_reel: { Args: { client: string }; Returns: string };
      team: {
        Args: Record<PropertyKey, never>;
        Returns: {
          email: string;
          joined_at: string;
          name: string;
          role: Database["public"]["Enums"]["team_role"];
          user_id: string;
          version: number;
        }[];
      };
    };
    Enums: {
      reel_step: "words" | "cover" | "video" | "overlay" | "finish";
      team_role: "owner" | "admin" | "member";
      voice_kind: "cloned" | "default" | "designed" | "library";
      voice_model: "eleven_v4" | "eleven_v4_turbo" | "eleven_v3";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      reel_step: ["words", "cover", "video", "overlay", "finish"],
      team_role: ["owner", "admin", "member"],
      voice_kind: ["cloned", "default", "designed", "library"],
      voice_model: ["eleven_v4", "eleven_v4_turbo", "eleven_v3"],
    },
  },
} as const;
