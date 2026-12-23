import { createContext, useContext } from 'react';

export const ACTIONS = {
    VIEW: 'view',
    ADD: 'add',
    EDIT: 'edit',
    DELETE: 'delete',
    PRINT: 'print',
    EXPORT: 'export',
    APPROVE: 'approve',
    PROCESS_TURNING: 'process_turning',
    PROCESS_BUFFING: 'process_buffing',
    PROCESS_PLATING: 'process_plating',
};

export const AuthContext = createContext(null);

export const useAuth = () => useContext(AuthContext);
