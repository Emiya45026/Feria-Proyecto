import React from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { User } from "@/services/userService";
import { Loader2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface DeleteUserDialogProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  user: User | null;
  onDelete: () => void;
  isDeleting?: boolean;
}

const DeleteUserDialog = ({
  isOpen,
  setIsOpen,
  user,
  onDelete,
  isDeleting = false,
}: DeleteUserDialogProps) => {
  const { language } = useLanguage();
  const isEs = language === "es";

  if (!user) return null;

  const handleCancel = () => {
    if (!isDeleting) {
      setIsOpen(false);
    }
  };

  const handleConfirm = () => {
    if (!isDeleting) {
      onDelete();
    }
  };

  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={(newOpen) => {
        if (!isDeleting || !newOpen) {
          setIsOpen(newOpen);
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{isEs ? "Eliminar usuario" : "Delete user"}</AlertDialogTitle>
          <AlertDialogDescription>
            {isEs
              ? `¿Estás seguro de eliminar a ${user.full_name || user.username}? Esta acción no se puede deshacer.`
              : `Are you sure you want to delete ${user.full_name || user.username}? This action cannot be undone.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={handleCancel} disabled={isDeleting}>
            {isEs ? "Cancelar" : "Cancel"}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={handleConfirm}
            disabled={isDeleting}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {isDeleting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {isEs ? "Eliminando..." : "Deleting..."}
              </>
            ) : isEs ? (
              "Eliminar"
            ) : (
              "Delete"
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default DeleteUserDialog;
