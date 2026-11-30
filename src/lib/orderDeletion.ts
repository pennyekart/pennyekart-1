export interface OrderDeletionAccess {
  isSuperAdmin: boolean;
  hasDeleteOrdersPermission: boolean;
}

export const canDeleteOrder = ({ isSuperAdmin }: OrderDeletionAccess) => isSuperAdmin;