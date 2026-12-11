export type LoginResponse = {
    token: string;
    player_id: string;
};

export type InventoryResponse = {
    player_id: string;
    items: string[];
};

export type LogoutResponse = {
    status: string;
};

export type HealthResponse = {
    status: string;
    active_sessions: number;
    open_tickets: number;
    rss_mb: number;
};

export type JoinMatchResponse = {
    ticket_id: string;
    status: string;
};

export type MatchStatusResponse = {
    status: string;
    match_id?: string;
};

export type AddItemResponse = {
    items: string[];
};

