
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "event_guests": {
                  Row: {
                    "added_by": string | null,"created_at": string,"event_id": string,"id": string,"name": string,"team_id": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "added_by"?: string | null,"created_at"?: string,"event_id": string,"id"?: string,"name": string,"team_id": string,"user_id"?: string | null
                  }
                  Update: {
                    "added_by"?: string | null,"created_at"?: string,"event_id"?: string,"id"?: string,"name"?: string,"team_id"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_guests_added_by_fkey"
      columns: ["added_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_guests_event_id_team_id_fkey"
      columns: ["event_id","team_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","team_id"]
    },{
      foreignKeyName: "event_guests_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_series": {
                  Row: {
                    "active": boolean,"cost_cents": number,"created_at": string,"created_by": string | null,"deadline_hours": number,"duration_minutes": number,"id": string,"kind": string,"min_players": number,"start_time": string,"starts_on": string,"team_id": string,"updated_at": string,"venue_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"cost_cents": number,"created_at"?: string,"created_by"?: string | null,"deadline_hours": number,"duration_minutes": number,"id"?: string,"kind": string,"min_players": number,"start_time": string,"starts_on": string,"team_id": string,"updated_at"?: string,"venue_id": string
                  }
                  Update: {
                    "active"?: boolean,"cost_cents"?: number,"created_at"?: string,"created_by"?: string | null,"deadline_hours"?: number,"duration_minutes"?: number,"id"?: string,"kind"?: string,"min_players"?: number,"start_time"?: string,"starts_on"?: string,"team_id"?: string,"updated_at"?: string,"venue_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_series_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_series_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_series_team_id_venue_id_fkey"
      columns: ["team_id","venue_id"]
isOneToOne: false
      referencedRelation: "venues"
      referencedColumns: ["team_id","id"]
    }
                  ]
                },"event_sides": {
                  Row: {
                    "confirmed_at": string,"event_id": string,"guest_id": string | null,"guest_name": string | null,"id": string,"side": string,"team_id": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "confirmed_at": string,"event_id": string,"guest_id"?: string | null,"guest_name"?: string | null,"id"?: string,"side": string,"team_id": string,"user_id"?: string | null
                  }
                  Update: {
                    "confirmed_at"?: string,"event_id"?: string,"guest_id"?: string | null,"guest_name"?: string | null,"id"?: string,"side"?: string,"team_id"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_sides_event_id_team_id_fkey"
      columns: ["event_id","team_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","team_id"]
    },{
      foreignKeyName: "event_sides_guest_id_fkey"
      columns: ["guest_id"]
isOneToOne: true
      referencedRelation: "event_guests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_sides_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "cost_cents": number,"created_at": string,"created_by": string | null,"deadline_hours": number,"ends_at": string,"id": string,"kind": string,"match_id": string | null,"min_players": number,"reminded_at": string | null,"rsvp_deadline": string,"series_date": string | null,"series_id": string | null,"starts_at": string,"status": string,"team_id": string,"tournament_day": string | null,"tournament_team_id": string | null,"updated_at": string,"venue_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cost_cents": number,"created_at"?: string,"created_by"?: string | null,"deadline_hours": number,"ends_at": string,"id"?: string,"kind": string,"match_id"?: string | null,"min_players": number,"reminded_at"?: string | null,"rsvp_deadline": string,"series_date"?: string | null,"series_id"?: string | null,"starts_at": string,"status"?: string,"team_id": string,"tournament_day"?: string | null,"tournament_team_id"?: string | null,"updated_at"?: string,"venue_id": string
                  }
                  Update: {
                    "cost_cents"?: number,"created_at"?: string,"created_by"?: string | null,"deadline_hours"?: number,"ends_at"?: string,"id"?: string,"kind"?: string,"match_id"?: string | null,"min_players"?: number,"reminded_at"?: string | null,"rsvp_deadline"?: string,"series_date"?: string | null,"series_id"?: string | null,"starts_at"?: string,"status"?: string,"team_id"?: string,"tournament_day"?: string | null,"tournament_team_id"?: string | null,"updated_at"?: string,"venue_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_team_id_series_id_fkey"
      columns: ["team_id","series_id"]
isOneToOne: false
      referencedRelation: "event_series"
      referencedColumns: ["team_id","id"]
    },{
      foreignKeyName: "events_team_id_venue_id_fkey"
      columns: ["team_id","venue_id"]
isOneToOne: false
      referencedRelation: "venues"
      referencedColumns: ["team_id","id"]
    }
                  ]
                },"expense_shares": {
                  Row: {
                    "amount_cents": number,"changed_at": string,"claimed_at": string | null,"confirmed_at": string | null,"expense_id": string,"guests": number,"id": string,"name": string,"plays": boolean,"status": string,"team_id": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"changed_at": string,"claimed_at"?: string | null,"confirmed_at"?: string | null,"expense_id": string,"guests": number,"id"?: string,"name": string,"plays": boolean,"status"?: never,"team_id": string,"user_id"?: string | null
                  }
                  Update: {
                    "amount_cents"?: number,"changed_at"?: string,"claimed_at"?: string | null,"confirmed_at"?: string | null,"expense_id"?: string,"guests"?: number,"id"?: string,"name"?: string,"plays"?: boolean,"status"?: never,"team_id"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_shares_expense_id_team_id_fkey"
      columns: ["expense_id","team_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id","team_id"]
    },{
      foreignKeyName: "expense_shares_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"expenses": {
                  Row: {
                    "created_at": string,"created_by": string | null,"event_id": string | null,"id": string,"paid_by": string | null,"payer_name": string,"plan_months": number | null,"plan_packs": number | null,"plan_paid_at": string | null,"plan_payment_id": string | null,"reminded_at": string | null,"team_id": string,"total_cents": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"event_id"?: string | null,"id"?: string,"paid_by"?: string | null,"payer_name": string,"plan_months"?: number | null,"plan_packs"?: number | null,"plan_paid_at"?: string | null,"plan_payment_id"?: string | null,"reminded_at"?: string | null,"team_id": string,"total_cents": number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"event_id"?: string | null,"id"?: string,"paid_by"?: string | null,"payer_name"?: string,"plan_months"?: number | null,"plan_packs"?: number | null,"plan_paid_at"?: string | null,"plan_payment_id"?: string | null,"reminded_at"?: string | null,"team_id"?: string,"total_cents"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "expenses_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_event_id_team_id_fkey"
      columns: ["event_id","team_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","team_id"]
    },{
      foreignKeyName: "expenses_paid_by_fkey"
      columns: ["paid_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"member_ratings": {
                  Row: {
                    "rated_by": string | null,"score": number,"team_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "rated_by"?: string | null,"score": number,"team_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "rated_by"?: string | null,"score"?: number,"team_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_ratings_rated_by_fkey"
      columns: ["rated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "member_ratings_team_id_user_id_fkey"
      columns: ["team_id","user_id"]
isOneToOne: true
      referencedRelation: "team_members"
      referencedColumns: ["team_id","user_id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "about": string | null,"created_at": string,"event_id": string | null,"expense_id": string | null,"id": string,"match_id": string | null,"payload": NonNullable<Json>,"poll_id": string | null,"read_at": string | null,"team_id": string | null,"type": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "about"?: string | null,"created_at"?: string,"event_id"?: string | null,"expense_id"?: string | null,"id"?: string,"match_id"?: string | null,"payload"?: NonNullable<Json>,"poll_id"?: string | null,"read_at"?: string | null,"team_id"?: string | null,"type": string,"user_id": string
                  }
                  Update: {
                    "about"?: string | null,"created_at"?: string,"event_id"?: string | null,"expense_id"?: string | null,"id"?: string,"match_id"?: string | null,"payload"?: NonNullable<Json>,"poll_id"?: string | null,"read_at"?: string | null,"team_id"?: string | null,"type"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_poll_id_fkey"
      columns: ["poll_id"]
isOneToOne: false
      referencedRelation: "polls"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"player_invites": {
                  Row: {
                    "answered_at": string | null,"created_at": string,"event_id": string,"id": string,"invited_by": string | null,"name": string,"position": string | null,"status": string,"team_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answered_at"?: string | null,"created_at": string,"event_id": string,"id"?: string,"invited_by"?: string | null,"name": string,"position"?: string | null,"status"?: string,"team_id": string,"user_id": string
                  }
                  Update: {
                    "answered_at"?: string | null,"created_at"?: string,"event_id"?: string,"id"?: string,"invited_by"?: string | null,"name"?: string,"position"?: string | null,"status"?: string,"team_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "player_invites_event_id_team_id_fkey"
      columns: ["event_id","team_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","team_id"]
    },{
      foreignKeyName: "player_invites_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_invites_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"player_locations": {
                  Row: {
                    "adult_at": string | null,"area_label": string,"available_days": (number)[],"lat": number,"lon": number,"max_distance_km": number,"open_for_match": boolean,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "adult_at"?: string | null,"area_label": string,"available_days"?: (number)[],"lat": number,"lon": number,"max_distance_km"?: number,"open_for_match"?: boolean,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "adult_at"?: string | null,"area_label"?: string,"available_days"?: (number)[],"lat"?: number,"lon"?: number,"max_distance_km"?: number,"open_for_match"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "player_locations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"poll_options": {
                  Row: {
                    "id": string,"label": string,"poll_id": string,"position": number,"team_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"label": string,"poll_id": string,"position": number,"team_id": string
                  }
                  Update: {
                    "id"?: string,"label"?: string,"poll_id"?: string,"position"?: number,"team_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "poll_options_poll_id_team_id_fkey"
      columns: ["poll_id","team_id"]
isOneToOne: false
      referencedRelation: "polls"
      referencedColumns: ["id","team_id"]
    }
                  ]
                },"poll_votes": {
                  Row: {
                    "answered_at": string,"option_id": string | null,"poll_id": string,"team_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answered_at": string,"option_id"?: string | null,"poll_id": string,"team_id": string,"user_id": string
                  }
                  Update: {
                    "answered_at"?: string,"option_id"?: string | null,"poll_id"?: string,"team_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "poll_votes_poll_id_option_id_fkey"
      columns: ["poll_id","option_id"]
isOneToOne: false
      referencedRelation: "poll_options"
      referencedColumns: ["poll_id","id"]
    },{
      foreignKeyName: "poll_votes_poll_id_team_id_fkey"
      columns: ["poll_id","team_id"]
isOneToOne: false
      referencedRelation: "polls"
      referencedColumns: ["id","team_id"]
    },{
      foreignKeyName: "poll_votes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"polls": {
                  Row: {
                    "closes_at": string,"created_at": string,"created_by": string | null,"id": string,"question": string,"reminded_at": string | null,"team_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "closes_at": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"question": string,"reminded_at"?: string | null,"team_id": string
                  }
                  Update: {
                    "closes_at"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"question"?: string,"reminded_at"?: string | null,"team_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "polls_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "polls_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"display_name": string,"email_alerts": boolean,"id": string,"locale": string,"position": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": string,"email_alerts"?: boolean,"id": string,"locale"?: string,"position"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"email_alerts"?: boolean,"id"?: string,"locale"?: string,"position"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"rsvps": {
                  Row: {
                    "answered_at": string,"event_id": string,"late": boolean,"status": string | null,"team_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answered_at": string,"event_id": string,"late"?: boolean,"status"?: string | null,"team_id": string,"user_id": string
                  }
                  Update: {
                    "answered_at"?: string,"event_id"?: string,"late"?: boolean,"status"?: string | null,"team_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rsvps_event_id_team_id_fkey"
      columns: ["event_id","team_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","team_id"]
    },{
      foreignKeyName: "rsvps_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"team_invites": {
                  Row: {
                    "code": string,"created_at": string,"created_by": string | null,"team_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"created_by"?: string | null,"team_id": string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"created_by"?: string | null,"team_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_invites_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_invites_team_id_fkey"
      columns: ["team_id"]
isOneToOne: true
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"team_members": {
                  Row: {
                    "joined_at": string,"team_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "joined_at"?: string,"team_id": string,"user_id": string
                  }
                  Update: {
                    "joined_at"?: string,"team_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_members_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"teams": {
                  Row: {
                    "admin_id": string,"captain_id": string,"city": string,"created_at": string,"id": string,"max_members": number,"name": string,"subscription_status": string,"trial_ends_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "admin_id": string,"captain_id": string,"city": string,"created_at"?: string,"id"?: string,"max_members"?: number,"name": string,"subscription_status"?: string,"trial_ends_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "admin_id"?: string,"captain_id"?: string,"city"?: string,"created_at"?: string,"id"?: string,"max_members"?: number,"name"?: string,"subscription_status"?: string,"trial_ends_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "teams_admin_is_member"
      columns: ["id","admin_id"]
isOneToOne: false
      referencedRelation: "team_members"
      referencedColumns: ["team_id","user_id"]
    },{
      foreignKeyName: "teams_captain_is_member"
      columns: ["id","captain_id"]
isOneToOne: false
      referencedRelation: "team_members"
      referencedColumns: ["team_id","user_id"]
    }
                  ]
                },"venues": {
                  Row: {
                    "address": string,"created_at": string,"id": string,"lat": number | null,"lon": number | null,"name": string,"team_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string,"created_at"?: string,"id"?: string,"lat"?: number | null,"lon"?: number | null,"name": string,"team_id": string,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string,"created_at"?: string,"id"?: string,"lat"?: number | null,"lon"?: number | null,"name"?: string,"team_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "venues_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_challenge":
{ Args: { "p_code": string,"p_team_id": string,"p_terms": string }; Returns: string
                           },
"accept_coach":
{ Args: { "p_adult": boolean,"p_knows_kept"?: boolean }; Returns: undefined
                           },
"accept_tournament_help":
{ Args: { "p_code": string }; Returns: string
                           },
"accept_tournament_invite":
{ Args: { "p_code": string,"p_name": string }; Returns: undefined
                           },
"activate_plan":
{ Args: { "p_cents": number,"p_free": boolean,"p_id": string,"p_months": number,"p_note": string,"p_packs": number,"p_request_id"?: string,"p_team_id": string }; Returns: string
                           },
"activate_tournament":
{ Args: { "p_cents": number,"p_id": string,"p_note": string,"p_request_id"?: string,"p_teams": number,"p_tournament_id": string }; Returns: string
                           },
"add_guest":
{ Args: { "p_event_id": string,"p_name": string }; Returns: string
                           },
"add_manager":
{ Args: { "p_email": string }; Returns: undefined
                           },
"add_tournament_helper":
{ Args: { "p_id": string,"p_name": string }; Returns: undefined
                           },
"add_tournament_teams":
{ Args: { "p_id": string,"p_names": (string)[] }; Returns: undefined
                           },
"answer_match_change":
{ Args: { "p_accept": boolean,"p_event_id": string,"p_proposal_id": string }; Returns: undefined
                           },
"answer_player_invite":
{ Args: { "p_accept": boolean,"p_event_id": string }; Returns: string
                           },
"block_team":
{ Args: { "p_code": string,"p_team_id": string }; Returns: undefined
                           },
"cancel_tournament":
{ Args: { "p_cancelled": boolean,"p_id": string }; Returns: undefined
                           },
"challenge_preview":
{ Args: { "p_code": string }; Returns: Json
                           },
"challenge_teams":
{ Args: { "p_event_id": string,"p_team_ids": (string)[] }; Returns: number
                           },
"claim_notifications":
{ Args: { "p_key": string }; Returns: Json
                           },
"claim_share":
{ Args: { "p_age_seconds"?: number,"p_expense_id": string,"p_paid": boolean }; Returns: string
                           },
"claim_tournament_team":
{ Args: { "p_code": string }; Returns: undefined
                           },
"clear_tournament_result":
{ Args: { "p_match_id": string,"p_version": number }; Returns: undefined
                           },
"coach_context":
{ Args: { "p_team_id"?: string }; Returns: Json
                           },
"coach_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"confirm_match_result":
{ Args: { "p_event_id": string,"p_them": number,"p_us": number }; Returns: undefined
                           },
"confirm_plan_payment":
{ Args: { "p_cents": number,"p_currency": string,"p_paid_at": string,"p_payment_id": string,"p_payment_intent": string,"p_session_id": string }; Returns: string
                           },
"confirm_tournament_team":
{ Args: { "p_confirmed": boolean,"p_team_id": string }; Returns: undefined
                           },
"create_event":
{ Args: { "p_address": string,"p_cost_cents": number,"p_date": string,"p_deadline_hours": number,"p_duration_minutes": number,"p_kind": string,"p_min_players": number,"p_team_id": string,"p_time": string,"p_venue": string,"p_weekly": boolean }; Returns: string
                           },
"create_match":
{ Args: { "p_address": string,"p_cost_cents": number,"p_date": string,"p_deadline_hours": number,"p_duration_minutes": number,"p_min_players": number,"p_opponent": string,"p_opponent_id"?: string,"p_team_id": string,"p_time": string,"p_venue": string }; Returns: string
                           },
"create_poll":
{ Args: { "p_days": number,"p_options": (string)[],"p_question": string,"p_team_id": string }; Returns: string
                           },
"create_team":
{ Args: { "p_city": string,"p_name": string }; Returns: string
                           },
"create_tournament":
{ Args: { "p_address": string,"p_adult": boolean,"p_format": string,"p_listed"?: boolean,"p_name": string,"p_show_scorers"?: boolean,"p_starts_on": string,"p_venue": string }; Returns: string
                           },
"decline_challenge":
{ Args: { "p_code": string,"p_team_id": string }; Returns: undefined
                           },
"delete_expense":
{ Args: { "p_expense_id": string }; Returns: undefined
                           },
"delete_tournament":
{ Args: { "p_id": string }; Returns: undefined
                           },
"dismiss_plan_request":
{ Args: { "p_request_id": string }; Returns: undefined
                           },
"dismiss_tournament_request":
{ Args: { "p_request_id": string }; Returns: undefined
                           },
"end_plan":
{ Args: { "p_note": string,"p_team_id": string }; Returns: undefined
                           },
"event_matches":
{ Args: { "p_event_id"?: string,"p_team_id"?: string }; Returns: {
              "event_id": string,"match": Json
            }[]
                           },
"external_tournaments":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"find_opponents":
{ Args: { "p_event_id": string }; Returns: {
              "city": string,"id": string,"level": string,"matches": number,"name": string,"up_to_km": number
            }[]
                           },
"find_players":
{ Args: { "p_event_id": string,"p_radius_km": number }; Returns: {
              "games": number,"name": string,"position": string,"up_to_km": number,"user_id": string
            }[]
                           },
"finish_coach_message":
{ Args: { "p_answer"?: string,"p_card"?: Json,"p_chat"?: string,"p_cost"?: number,"p_id": string,"p_question"?: string,"p_result"?: string }; Returns: undefined
                           },
"finish_notifications":
{ Args: { "p_key": string,"p_results": Json }; Returns: undefined
                           },
"forget_match_area":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"forget_open_area":
{ Args: { "p_team_id": string }; Returns: undefined
                           },
"forget_push_device":
{ Args: { "p_endpoint": string }; Returns: undefined
                           },
"invite_players":
{ Args: { "p_event_id": string,"p_user_ids": (string)[] }; Returns: number
                           },
"invite_preview":
{ Args: { "p_code": string }; Returns: {
              "admin_name": string,"already_member": boolean,"city": string,"max_members": number,"members": number,"name": string,"team_id": string
            }[]
                           },
"join_team":
{ Args: { "p_code": string }; Returns: string
                           },
"leave_team":
{ Args: { "p_team_id": string }; Returns: undefined
                           },
"leave_tournament_help":
{ Args: { "p_id": string }; Returns: undefined
                           },
"link_tournament_team":
{ Args: { "p_entry_id": string,"p_team_id"?: string }; Returns: undefined
                           },
"list_managers":
{ Args: Record<PropertyKey, never>; Returns: {
              "email": string,"id": string,"is_owner": boolean,"name": string
            }[]
                           },
"list_tournament":
{ Args: { "p_id": string,"p_listed": boolean }; Returns: undefined
                           },
"manager_coach":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"manager_coach_chats":
{ Args: { "p_before"?: string }; Returns: Json
                           },
"manager_log":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"manager_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"manager_team":
{ Args: { "p_team_id": string }; Returns: Json
                           },
"manager_teams":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"manager_tournament":
{ Args: { "p_id": string }; Returns: Json
                           },
"manager_tournaments":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mark_tournament_paid":
{ Args: { "p_paid": boolean,"p_team_id": string }; Returns: undefined
                           },
"match_contacts":
{ Args: { "p_event_id": string }; Returns: {
              "name": string,"phone": string
            }[]
                           },
"move_tournament_match":
{ Args: { "p_date": string,"p_match_id": string,"p_pitch": number,"p_time": string }; Returns: undefined
                           },
"my_challenges":
{ Args: Record<PropertyKey, never>; Returns: {
              "code": string,"opponent": string,"starts_at": string,"team": string,"team_id": string,"venue": string
            }[]
                           },
"my_game_invites":
{ Args: Record<PropertyKey, never>; Returns: {
              "address": string,"cancelled": boolean,"each_cents": number,"ends_at": string,"event_id": string,"going": number,"invited_by": string,"kind": string,"lat": number,"lon": number,"min_players": number,"side": string,"starts_at": string,"status": string,"team": string,"venue": string
            }[]
                           },
"my_guest_payments":
{ Args: Record<PropertyKey, never>; Returns: {
              "amount_cents": number,"event_id": string,"expense_id": string,"kind": string,"payer": string,"starts_at": string,"status": string,"team": string,"venue": string
            }[]
                           },
"my_manager_role":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"my_tournament":
{ Args: { "p_id": string }; Returns: Json
                           },
"my_tournaments":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"new_team_plan":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"open_team_settings":
{ Args: { "p_team_id": string }; Returns: Json
                           },
"order_level_teams":
{ Args: { "p_id": string,"p_team_ids": (string)[] }; Returns: undefined
                           },
"past_opponents":
{ Args: { "p_team_id": string }; Returns: {
              "city": string,"id": string,"name": string
            }[]
                           },
"plan_tournament":
{ Args: { "p_break"?: number,"p_first_time": string,"p_format": string,"p_gap": number,"p_groups": number,"p_id": string,"p_last_time": string,"p_legs": number,"p_minutes": number,"p_parts"?: number,"p_pitches": number,"p_shuffle": boolean,"p_starts_on": string,"p_third": boolean,"p_through": number,"p_weekly": boolean }; Returns: undefined
                           },
"push_public_key":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"read_challenge_notifications":
{ Args: { "p_code": string }; Returns: undefined
                           },
"read_expense_notifications":
{ Args: { "p_expense_id": string }; Returns: undefined
                           },
"read_notifications":
{ Args: { "p_event_id"?: string }; Returns: undefined
                           },
"read_plan_notifications":
{ Args: { "p_team_id": string }; Returns: undefined
                           },
"read_poll_notifications":
{ Args: { "p_poll_id": string }; Returns: undefined
                           },
"read_tournament_notifications":
{ Args: { "p_id": string }; Returns: undefined
                           },
"record_expense":
{ Args: { "p_event_id": string,"p_paid_by": string,"p_people": Json,"p_total_cents": number }; Returns: string
                           },
"record_plan_expense":
{ Args: { "p_payment_id": string,"p_user_ids": (string)[] }; Returns: string
                           },
"refund_by_hand":
{ Args: { "p_cents": number,"p_note": string,"p_payment_id": string }; Returns: undefined
                           },
"refund_plan_payment":
{ Args: { "p_cents": number,"p_payment_intent": string,"p_refunded_at": string }; Returns: string
                           },
"refund_tournament":
{ Args: { "p_cents": number,"p_note": string,"p_payment_id": string }; Returns: undefined
                           },
"remind_event":
{ Args: { "p_event_id": string }; Returns: {
              "people": number,"sends_at": string,"without_push": number
            }[]
                           },
"remind_expense":
{ Args: { "p_expense_id": string }; Returns: {
              "people": number,"sends_at": string,"without_push": number
            }[]
                           },
"remind_poll":
{ Args: { "p_poll_id": string }; Returns: {
              "people": number,"sends_at": string,"without_push": number
            }[]
                           },
"remove_external_tournament":
{ Args: { "p_id": string }; Returns: undefined
                           },
"remove_guest":
{ Args: { "p_guest_id": string }; Returns: undefined
                           },
"remove_manager":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"remove_member":
{ Args: { "p_team_id": string,"p_user_id": string }; Returns: undefined
                           },
"remove_tournament_helper":
{ Args: { "p_helper_id": string }; Returns: undefined
                           },
"remove_tournament_team":
{ Args: { "p_team_id": string }; Returns: undefined
                           },
"rename_tournament_scorer":
{ Args: { "p_name": string,"p_new_name": string,"p_team_id": string }; Returns: undefined
                           },
"rename_tournament_team":
{ Args: { "p_name": string,"p_team_id": string }; Returns: undefined
                           },
"renew_invite":
{ Args: { "p_team_id": string }; Returns: string
                           },
"renew_tournament_invite":
{ Args: { "p_team_id": string }; Returns: undefined
                           },
"request_plan":
{ Args: { "p_consent": boolean,"p_months": number,"p_packs": number,"p_team_id": string }; Returns: undefined
                           },
"request_tournament":
{ Args: { "p_consent": boolean,"p_id": string,"p_teams": number }; Returns: undefined
                           },
"run_tournament_match":
{ Args: { "p_from": string,"p_match_id": string,"p_to": string,"p_version": number }; Returns: undefined
                           },
"save_external_tournament":
{ Args: { "p_first_day": string,"p_id": string,"p_info"?: string,"p_last_day"?: string,"p_link"?: string,"p_name": string,"p_new": boolean,"p_place": string }; Returns: undefined
                           },
"save_match_area":
{ Args: { "p_area": string,"p_lat": number,"p_lon": number }; Returns: undefined
                           },
"save_match_result":
{ Args: { "p_event_id": string,"p_players": Json,"p_them": number,"p_us": number,"p_version"?: string }; Returns: undefined
                           },
"save_match_settings":
{ Args: { "p_adult"?: boolean,"p_days": (number)[],"p_max_distance_km": number,"p_open": boolean }; Returns: undefined
                           },
"save_open_area":
{ Args: { "p_area": string,"p_lat": number,"p_lon": number,"p_team_id": string }; Returns: undefined
                           },
"save_open_team":
{ Args: { "p_adult"?: boolean,"p_days": (number)[],"p_level": string,"p_max_distance_km": number,"p_open": boolean,"p_team_id": string }; Returns: undefined
                           },
"save_plan_session":
{ Args: { "p_payment_id": string,"p_session_id": string,"p_url": string }; Returns: undefined
                           },
"save_push_device":
{ Args: { "p_auth": string,"p_endpoint": string,"p_p256dh": string,"p_welcome"?: boolean }; Returns: boolean
                           },
"save_staff_phone":
{ Args: { "p_phone"?: string,"p_team_id": string }; Returns: undefined
                           },
"save_tournament_result":
{ Args: { "p_away": number,"p_away_pens"?: number,"p_home": number,"p_home_pens"?: number,"p_match_id": string,"p_no_show"?: string,"p_scorers"?: Json,"p_version": number }; Returns: undefined
                           },
"save_vapid_keys":
{ Args: { "p_key": string,"p_private": string,"p_public": string }; Returns: string
                           },
"set_captain":
{ Args: { "p_team_id": string,"p_user_id": string }; Returns: undefined
                           },
"set_coach_state":
{ Args: { "p_state": string }; Returns: undefined
                           },
"set_event_cancelled":
{ Args: { "p_cancelled": boolean,"p_event_id": string }; Returns: undefined
                           },
"set_pitch_location":
{ Args: { "p_lat": number,"p_lon": number,"p_venue_id": string }; Returns: undefined
                           },
"set_rating":
{ Args: { "p_score": number,"p_team_id": string,"p_user_id": string }; Returns: undefined
                           },
"set_rsvp":
{ Args: { "p_age_seconds"?: number,"p_event_id": string,"p_status": string }; Returns: {
              "answered_at": string,"late": boolean,"status": string
            }[]
                           },
"set_sides":
{ Args: { "p_bibs": (string)[],"p_event_id": string,"p_no_bibs": (string)[] }; Returns: undefined
                           },
"set_tournament_entry":
{ Args: { "p_cents": number,"p_id": string }; Returns: undefined
                           },
"set_tournament_prizes":
{ Args: { "p_id": string,"p_prizes": (string)[] }; Returns: undefined
                           },
"settle_share":
{ Args: { "p_action": string,"p_share_id": string }; Returns: string
                           },
"show_tournament_scorers":
{ Args: { "p_id": string,"p_show": boolean }; Returns: undefined
                           },
"start_coach_message":
{ Args: { "p_reserve": number,"p_user_id": string }; Returns: Json
                           },
"start_plan_payment":
{ Args: { "p_consent": boolean,"p_months": number,"p_packs": number,"p_team_id": string }; Returns: Json
                           },
"stop_series":
{ Args: { "p_event_id": string }; Returns: undefined
                           },
"stop_tournament":
{ Args: { "p_note": string,"p_stopped": boolean,"p_tournament_id": string }; Returns: undefined
                           },
"swap_tournament_teams":
{ Args: { "p_first": string,"p_id": string,"p_second": string }; Returns: undefined
                           },
"team_plan":
{ Args: { "p_team_id": string }; Returns: Json
                           },
"team_results":
{ Args: { "p_team_id": string }; Returns: Json
                           },
"tournament_games":
{ Args: { "p_event_id"?: string,"p_team_id"?: string }; Returns: {
              "event_id": string,"tournament": Json
            }[]
                           },
"tournament_helper_invite":
{ Args: { "p_code": string }; Returns: Json
                           },
"tournament_invite":
{ Args: { "p_code": string }; Returns: Json
                           },
"tournament_list":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"tournament_page":
{ Args: { "p_code": string,"p_seen"?: number }; Returns: Json
                           },
"transfer_admin":
{ Args: { "p_team_id": string,"p_user_id": string }; Returns: undefined
                           },
"unblock_team":
{ Args: { "p_blocked_id": string,"p_team_id": string }; Returns: undefined
                           },
"update_event":
{ Args: { "p_address": string,"p_cost_cents": number,"p_date": string,"p_deadline_hours": number,"p_duration_minutes": number,"p_event_id": string,"p_min_players": number,"p_scope": string,"p_time": string,"p_venue": string }; Returns: undefined
                           },
"update_match":
{ Args: { "p_address": string,"p_cost_cents": number,"p_date": string,"p_deadline_hours": number,"p_duration_minutes": number,"p_event_id": string,"p_min_players": number,"p_opponent": string,"p_opponent_id"?: string,"p_time": string,"p_venue": string }; Returns: string
                           },
"update_tournament":
{ Args: { "p_address": string,"p_id": string,"p_name": string,"p_starts_on": string,"p_venue": string }; Returns: undefined
                           },
"vote_poll":
{ Args: { "p_age_seconds"?: number,"p_option_id": string,"p_poll_id": string }; Returns: {
              "answered_at": string,"option_id": string
            }[]
                           },
"withdraw_challenge":
{ Args: { "p_event_id": string,"p_team_id": string }; Returns: undefined
                           },
"withdraw_match_change":
{ Args: { "p_event_id": string }; Returns: undefined
                           },
"withdraw_tournament_team":
{ Args: { "p_left": boolean,"p_team_id": string }; Returns: undefined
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
