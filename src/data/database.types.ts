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
      client_facts: {
        Row: {
          client_id: string;
          field: Database["public"]["Enums"]["fact_field"];
          id: string;
          label: string | null;
          position: number;
          storage_path: string | null;
          unsure: boolean;
          unsure_note: string | null;
          unsure_source: string | null;
          value: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          field: Database["public"]["Enums"]["fact_field"];
          id?: string;
          label?: string | null;
          position: number;
          storage_path?: string | null;
          unsure?: boolean;
          unsure_note?: string | null;
          unsure_source?: string | null;
          value: string;
        };
        Update: {
          client_id?: string;
          field?: Database["public"]["Enums"]["fact_field"];
          id?: string;
          label?: string | null;
          position?: number;
          storage_path?: string | null;
          unsure?: boolean;
          unsure_note?: string | null;
          unsure_source?: string | null;
          value?: string;
        };
        Relationships: [
          {
            foreignKeyName: "client_facts_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
        ];
      };
      clients: {
        Row: {
          brand_version: number;
          business_version: number;
          created_at: string;
          id: string;
          name: string;
          updated_at: string;
          updated_by_name: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          brand_version?: number;
          business_version?: number;
          created_at?: string;
          id?: string;
          name: string;
          updated_at?: string;
          updated_by_name?: string;
          version?: number;
        };
        Update: {
          brand_version?: number;
          business_version?: number;
          created_at?: string;
          id?: string;
          name?: string;
          updated_at?: string;
          updated_by_name?: string;
          version?: number;
        };
        Relationships: [];
      };
      invites: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          role: Database["public"]["Enums"]["role"];
          token: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          id?: string;
          role: Database["public"]["Enums"]["role"];
          token?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          role?: Database["public"]["Enums"]["role"];
          token?: string;
        };
        Relationships: [];
      };
      members: {
        Row: {
          joined_at: string;
          name: string;
          role: Database["public"]["Enums"]["role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          joined_at?: string;
          name: string;
          role: Database["public"]["Enums"]["role"];
          user_id: string;
        };
        Update: {
          joined_at?: string;
          name?: string;
          role?: Database["public"]["Enums"]["role"];
          user_id?: string;
        };
        Relationships: [];
      };
      people: {
        Row: {
          client_id: string;
          created_at: string;
          id: string;
          ipa: string | null;
          name: string;
          sounds_like: string | null;
          title: string | null;
          version: number;
          voice_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          id?: string;
          ipa?: string | null;
          name: string;
          sounds_like?: string | null;
          title?: string | null;
          version?: number;
          voice_id?: string | null;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          id?: string;
          ipa?: string | null;
          name?: string;
          sounds_like?: string | null;
          title?: string | null;
          version?: number;
          voice_id?: string | null;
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
      photos: {
        Row: {
          client_id: string;
          file_name: string;
          id: string;
          object_id: string | null;
          person_id: string | null;
          position: number;
          storage_path: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          file_name: string;
          id?: string;
          object_id?: string | null;
          person_id?: string | null;
          position: number;
          storage_path: string;
        };
        Update: {
          client_id?: string;
          file_name?: string;
          id?: string;
          object_id?: string | null;
          person_id?: string | null;
          position?: number;
          storage_path?: string;
        };
        Relationships: [
          {
            foreignKeyName: "photos_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "photos_object_id_client_id_fkey";
            columns: ["object_id", "client_id"];
            isOneToOne: false;
            referencedRelation: "reference_objects";
            referencedColumns: ["id", "client_id"];
          },
          {
            foreignKeyName: "photos_person_id_client_id_fkey";
            columns: ["person_id", "client_id"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id", "client_id"];
          },
        ];
      };
      reference_objects: {
        Row: {
          client_id: string;
          created_at: string;
          id: string;
          name: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          id?: string;
          name: string;
          version?: number;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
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
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      accept_invite: {
        Args: { invite_token: string; member_name: string };
        Returns: Database["public"]["Enums"]["role"];
      };
      can_manage: { Args: Record<PropertyKey, never>; Returns: boolean };
      editor_name: { Args: Record<PropertyKey, never>; Returns: string };
      invite_role: { Args: { invite_token: string }; Returns: Database["public"]["Enums"]["role"] };
      is_member: { Args: Record<PropertyKey, never>; Returns: boolean };
      my_role: { Args: Record<PropertyKey, never>; Returns: Database["public"]["Enums"]["role"] };
      refuse_stale_save: { Args: Record<PropertyKey, never>; Returns: undefined };
      remove_member: { Args: { member_id: string }; Returns: undefined };
      rename_me: { Args: { new_name: string }; Returns: undefined };
      save_facts: {
        Args: { card: string; facts: Json; read_version: number; target_client: string };
        Returns: undefined;
      };
      save_object: {
        Args: {
          existing_object?: string;
          object_name: string;
          object_photos: Json;
          read_version?: number;
          target_client: string;
        };
        Returns: string;
      };
      save_person: {
        Args: { person: Json; person_photos: Json; target_client: string };
        Returns: string;
      };
      set_member_role: {
        Args: { member_id: string; new_role: Database["public"]["Enums"]["role"] };
        Returns: undefined;
      };
      set_voice: { Args: { new_voice: string; target_person: string }; Returns: undefined };
      team: {
        Args: Record<PropertyKey, never>;
        Returns: {
          email: string;
          joined_at: string;
          name: string;
          role: Database["public"]["Enums"]["role"];
          user_id: string;
        }[];
      };
    };
    Enums: {
      fact_field:
        | "name_in_content"
        | "phone"
        | "email"
        | "website"
        | "service"
        | "city"
        | "offer"
        | "logo"
        | "color"
        | "tagline";
      role: "owner" | "admin" | "member";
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
      fact_field: [
        "name_in_content",
        "phone",
        "email",
        "website",
        "service",
        "city",
        "offer",
        "logo",
        "color",
        "tagline",
      ],
      role: ["owner", "admin", "member"],
    },
  },
} as const;
