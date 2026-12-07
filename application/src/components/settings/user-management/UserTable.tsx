
import React from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Edit, Trash2 } from "lucide-react";
import { User } from "@/services/userService";
import { useLanguage } from "@/contexts/LanguageContext";

export interface UserTableProps {
  users: User[];
  onUserUpdate: (user: User) => void;
  onUserDelete: (user: User) => void;
}

const UserTable = ({ users, onUserUpdate, onUserDelete }: UserTableProps) => {
  const { language } = useLanguage();
  const isEs = language === "es";

  // Helper function to get the user's initials for the avatar fallback
  const getUserInitials = (user: User): string => {
    return (user.full_name || user.username || "").substring(0, 2).toUpperCase();
  };

  return (
    <div className="border border-border/80 rounded-xl overflow-hidden bg-card">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>{isEs ? "Usuario" : "User"}</TableHead>
            <TableHead>{isEs ? "Nombre de usuario" : "Username"}</TableHead>
            <TableHead>{isEs ? "Correo" : "Email"}</TableHead>
            <TableHead>{isEs ? "Rol" : "Role"}</TableHead>
            <TableHead>{isEs ? "Estado" : "Status"}</TableHead>
            <TableHead className="text-right">{isEs ? "Acciones" : "Actions"}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                {isEs ? "No se encontraron usuarios" : "No users found"}
              </TableCell>
            </TableRow>
          ) : (
            users.map((user) => (
              <TableRow key={user.id}>
                <TableCell className="font-medium">
                  <div className="flex items-center gap-3">
                    <Avatar className="h-8 w-8">
                      {user.avatar ? (
                        <AvatarImage 
                          src={user.avatar} 
                          alt={user.full_name || user.username} 
                        />
                      ) : (
                        <AvatarFallback>
                          {getUserInitials(user)}
                        </AvatarFallback>
                      )}
                    </Avatar>
                    <span>{user.full_name || "-"}</span>
                  </div>
                </TableCell>
                <TableCell className="font-mono text-xs">{user.username}</TableCell>
                <TableCell>{user.email}</TableCell>
                <TableCell>
                  {(() => {
                    const r = (user.role || "executive").toLowerCase();
                    if (r === "superadmin") {
                      return (
                        <Badge variant="outline" className="bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 font-mono text-[11px]">
                          Super Admin
                        </Badge>
                      );
                    }
                    if (r === "admin") {
                      return (
                        <Badge variant="outline" className="bg-primary/10 text-foreground border-border font-mono text-[11px]">
                          {isEs ? "Administrador" : "Admin"}
                        </Badge>
                      );
                    }
                    if (r === "technical") {
                      return (
                        <Badge variant="outline" className="bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30 font-mono text-[11px]">
                          {isEs ? "Técnico TI" : "Technical IT"}
                        </Badge>
                      );
                    }
                    return (
                      <Badge variant="outline" className="bg-secondary text-muted-foreground border-border font-mono text-[11px]">
                        {isEs ? "Ejecutivo" : "Executive"}
                      </Badge>
                    );
                  })()}
                </TableCell>
                <TableCell>
                  {user.isActive !== false ? (
                    <Badge variant="outline" className="bg-emerald-500/10 text-emerald-400 border-emerald-500/30">
                      {isEs ? "Activo" : "Active"}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-rose-500/10 text-rose-400 border-rose-500/30">
                      {isEs ? "Inactivo" : "Inactive"}
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-right space-x-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0"
                    onClick={() => onUserUpdate(user)}
                  >
                    <Edit className="h-4 w-4" />
                    <span className="sr-only">{isEs ? "Editar" : "Edit"}</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0 text-rose-400 hover:text-rose-300 hover:bg-rose-500/10"
                    onClick={() => onUserDelete(user)}
                  >
                    <Trash2 className="h-4 w-4" />
                    <span className="sr-only">{isEs ? "Eliminar" : "Delete"}</span>
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
};

export default UserTable;
